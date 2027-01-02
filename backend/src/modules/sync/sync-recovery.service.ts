import {
  ForbiddenException,
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import type { SyncPushOperation, SyncPushRequest } from "@app/shared";
import type { Prisma, SyncOwnerReviewRecovery } from "@prisma/client";
import { PrismaService } from "../../prisma/prisma.service";
import type { AuthenticatedSessionContext } from "../auth/auth.types";
import { WorkspaceService } from "../workspace/workspace.service";
import { fingerprint, SyncService, toRejection, type Context } from "./sync.service";

const RETENTION_MS = 90 * 24 * 60 * 60 * 1000;

interface StoredProposal {
  operation: SyncPushOperation;
  clientVersion: string;
  payloadVersion: string;
}

@Injectable()
export class SyncRecoveryService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(WorkspaceService) private readonly workspaces: WorkspaceService,
    @Inject(SyncService) private readonly sync: SyncService,
  ) {}

  /**
   * Restricted submission (BR-004): a revoked manager hands over pending work. Nothing is applied
   * and nothing about the workspace is returned. Sending it again reports the current status.
   */
  async submit(workspaceId: string, auth: AuthenticatedSessionContext, request: SyncPushRequest) {
    const userId = auth.user.id;
    const revoked = await this.prisma.workspaceMembership.findFirst({
      where: { workspaceId, userId, workspaceRole: "manager", accessStatus: "revoked" },
      select: { id: true },
    });
    if (!revoked) {
      throw new ForbiddenException("Recovery is only for a revoked manager of this workspace.");
    }

    const proposals: { operationId: string; status: string }[] = [];
    for (const operation of request.operations) {
      const proposal: StoredProposal = {
        operation,
        clientVersion: request.clientVersion,
        payloadVersion: request.payloadVersion,
      };
      proposals.push({
        operationId: operation.operationId,
        status: await this.store(workspaceId, userId, proposal),
      });
    }
    return { proposals };
  }

  async listPending(workspaceId: string, auth: AuthenticatedSessionContext) {
    await this.assertOwner(workspaceId, auth);
    const rows = await this.prisma.syncOwnerReviewRecovery.findMany({
      where: { workspaceId, reviewStatus: "pending" },
      orderBy: { createdAt: "asc" },
      include: { originUser: { select: { id: true, name: true } } },
    });
    return rows.map((row) => ({
      id: row.id,
      origin: row.originUser,
      operation: (row.proposalPayload as unknown as StoredProposal).operation,
      submittedAt: row.createdAt.toISOString(),
    }));
  }

  /** The owner's authority applies the change, with all the usual checks. */
  async accept(workspaceId: string, auth: AuthenticatedSessionContext, id: string) {
    await this.assertOwner(workspaceId, auth);
    const row = await this.findPending(workspaceId, id);
    const { operation, ...versions } = row.proposalPayload as unknown as StoredProposal;
    const context: Context = { workspaceId, auth, originUserId: row.originUserId, request: versions };

    // A refusal leaves the proposal pending, so that it is not lost.
    const refuse = (errorCode: string, message: string) => ({
      id,
      reviewStatus: "pending" as const,
      errorCode,
      message,
    });

    if (!(await this.sync.dependenciesAccepted(workspaceId, operation))) {
      return refuse("DEPENDENCY_NOT_ACCEPTED", "Accept the proposals it depends on first.");
    }

    try {
      const apply = await this.sync.prepare(context, operation);
      const resultRevision = await this.prisma.$transaction(async (tx) => {
        await this.markReviewed(tx, row, auth.user.id, "accepted");
        const revision = await apply(tx);
        await tx.syncOperationOutcome.create({
          data: this.sync.outcomeRow(context, operation, "accepted", revision, null),
        });
        return revision;
      });
      return { id, reviewStatus: "accepted" as const, resultRevision };
    } catch (error) {
      const rejection = toRejection(error);
      if (!rejection) throw error;
      return refuse(rejection.code, rejection.message);
    }
  }

  async reject(workspaceId: string, auth: AuthenticatedSessionContext, id: string) {
    await this.assertOwner(workspaceId, auth);
    const row = await this.findPending(workspaceId, id);
    const { operation, ...versions } = row.proposalPayload as unknown as StoredProposal;
    const context: Context = { workspaceId, auth, originUserId: row.originUserId, request: versions };

    await this.prisma.$transaction(async (tx) => {
      await this.markReviewed(tx, row, auth.user.id, "rejected");
      await tx.syncOperationOutcome.create({
        data: this.sync.outcomeRow(context, operation, "rejected", null, "REJECTED_BY_OWNER"),
      });
    });
    return { id, reviewStatus: "rejected" as const };
  }

  private async store(workspaceId: string, originUserId: string, proposal: StoredProposal) {
    const { operation } = proposal;
    const key = { workspaceId, operationId: operation.operationId };

    const processed = await this.prisma.syncOperationOutcome.findUnique({
      where: { workspaceId_operationId: key },
    });
    if (processed) {
      const same =
        processed.originUserId === originUserId && processed.requestFingerprint === fingerprint(operation);
      return same ? processed.outcomeStatus : "operation_id_reused";
    }

    // Does nothing if the id is already there, including when two requests arrive together.
    await this.prisma.syncOwnerReviewRecovery.createMany({
      data: [
        {
          ...key,
          originUserId,
          entityType: operation.entityType,
          entityId: operation.entityId,
          proposalPayload: proposal as unknown as Prisma.InputJsonValue,
          expiresAt: new Date(Date.now() + RETENTION_MS),
        },
      ],
      skipDuplicates: true,
    });

    const stored = await this.prisma.syncOwnerReviewRecovery.findUniqueOrThrow({
      where: { workspaceId_operationId: key },
    });
    const same =
      stored.originUserId === originUserId &&
      fingerprint((stored.proposalPayload as unknown as StoredProposal).operation) === fingerprint(operation);
    return same ? stored.reviewStatus : "operation_id_reused";
  }

  private async assertOwner(workspaceId: string, auth: AuthenticatedSessionContext) {
    const access = await this.workspaces.assertWorkspaceAccess(auth, workspaceId);
    if (access.workspaceRole !== "owner") {
      throw new ForbiddenException("Only the owner can review recovered work.");
    }
  }

  private async findPending(workspaceId: string, id: string) {
    const row = await this.prisma.syncOwnerReviewRecovery.findFirst({
      where: { id, workspaceId, reviewStatus: "pending" },
    });
    if (!row) throw new NotFoundException("Pending proposal not found.");
    return row;
  }

  private async markReviewed(
    tx: Prisma.TransactionClient,
    row: SyncOwnerReviewRecovery,
    reviewerUserId: string,
    reviewStatus: "accepted" | "rejected",
  ) {
    const changed = await tx.syncOwnerReviewRecovery.updateMany({
      where: { id: row.id, reviewStatus: "pending" },
      data: { reviewStatus, reviewerUserId, reviewedAt: new Date() },
    });
    if (changed.count !== 1) {
      throw new HttpException("This proposal was already reviewed.", HttpStatus.CONFLICT);
    }
  }
}
