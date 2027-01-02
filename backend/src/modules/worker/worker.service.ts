import {
  ConflictException,
  ForbiddenException,
  Injectable,
  Inject,
  NotFoundException,
} from "@nestjs/common";
import {
  p5WorkerCreateSchema,
  type P5WorkerCreate,
  type P5WorkerUpdate,
} from "@app/shared";
import type { Prisma, Worker } from "@prisma/client";
import { PrismaService } from "../../prisma/prisma.service";
import type { AuthenticatedSessionContext } from "../auth/auth.types";
import { parseBody } from "../auth/auth.validation";
import { WorkspaceService } from "../workspace/workspace.service";
import type { WorkspaceAccessContext } from "../workspace/workspace.types";
import { WorkerResponseDto } from "./worker.dto";

@Injectable()
export class WorkerService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(WorkspaceService) private readonly workspaceService: WorkspaceService,
  ) {}

  async list(workspaceId: string, auth: AuthenticatedSessionContext) {
    const access = await this.authorize(auth, workspaceId, "worker.consult");
    const rows = await this.prisma.worker.findMany({
      where: {
        workspaceId,
        ...(access.workspaceRole === "manager"
          ? { availability: { some: { membershipId: access.membershipId } } }
          : {}),
      },
      orderBy: [{ fullName: "asc" }, { id: "asc" }],
    });
    return rows.map((row) => this.toResponse(row));
  }

  async get(
    workspaceId: string,
    workerId: string,
    auth: AuthenticatedSessionContext,
  ) {
    const access = await this.authorize(auth, workspaceId, "worker.consult");
    const worker = await this.findAccessibleWorker(workspaceId, workerId, access);
    if (!worker) {
      throw new NotFoundException("Worker not found.");
    }
    return this.toResponse(worker);
  }

  async create(
    workspaceId: string,
    auth: AuthenticatedSessionContext,
    input: P5WorkerCreate,
  ) {
    const access = await this.authorizeCreate(auth, workspaceId);
    const worker = await this.prisma.$transaction((tx) =>
      this.createWithin(tx, access, auth.user.id, input),
    );
    return this.toResponse(worker);
  }

  authorizeConsult(auth: AuthenticatedSessionContext, workspaceId: string) {
    return this.authorize(auth, workspaceId, "worker.consult");
  }

  /** The workers among these ids that the caller may see. */
  async findSnapshots(access: WorkspaceAccessContext, ids: string[]) {
    const rows = await this.prisma.worker.findMany({
      where: {
        workspaceId: access.workspaceId,
        id: { in: ids },
        ...(access.workspaceRole === "manager"
          ? { availability: { some: { membershipId: access.membershipId } } }
          : {}),
      },
    });
    return rows.map((row) => this.toResponse(row));
  }

  authorizeCreate(auth: AuthenticatedSessionContext, workspaceId: string) {
    return this.authorize(auth, workspaceId, "worker.create");
  }

  /** Writes a worker inside the caller's transaction. The caller must call authorizeCreate first. */
  async createWithin(
    tx: Prisma.TransactionClient,
    access: WorkspaceAccessContext,
    userId: string,
    input: P5WorkerCreate,
    id?: string,
  ) {
    const { workspaceId } = access;
    const created = await tx.worker.create({
      data: { ...input, ...(id ? { id } : {}), workspaceId, createdByUserId: userId },
    });

    if (access.workspaceRole === "manager") {
      await tx.workerAvailability.create({
        data: { workspaceId, membershipId: access.membershipId, workerId: created.id },
      });
    }

    return created;
  }

  async update(
    workspaceId: string,
    workerId: string,
    auth: AuthenticatedSessionContext,
    input: P5WorkerUpdate,
  ) {
    const access = await this.authorizeUpdate(auth, workspaceId);
    const updated = await this.prisma.$transaction((tx) =>
      this.updateWithin(tx, access, workerId, input),
    );
    return this.toResponse(updated);
  }

  authorizeUpdate(auth: AuthenticatedSessionContext, workspaceId: string) {
    return this.authorize(auth, workspaceId, "worker.update");
  }

  /** The worker as the caller may see it, or null. */
  async findSnapshot(access: WorkspaceAccessContext, workerId: string) {
    const worker = await this.findAccessibleWorker(access.workspaceId, workerId, access);
    return worker ? this.toResponse(worker) : null;
  }

  /** Updates a worker inside the caller's transaction. The caller must call authorizeUpdate first. */
  async updateWithin(
    tx: Prisma.TransactionClient,
    access: WorkspaceAccessContext,
    workerId: string,
    input: P5WorkerUpdate,
  ) {
    const { workspaceId } = access;
    const worker = await this.findAccessibleWorker(workspaceId, workerId, access, tx);
    if (!worker) {
      throw new NotFoundException("Worker not found.");
    }
    if (worker.revision !== input.baseRevision) {
      throw new ConflictException("Worker revision is out of date.");
    }

    const { baseRevision, ...changes } = input;
    const checked = parseBody(p5WorkerCreateSchema, {
      fullName: worker.fullName,
      telephone: worker.telephone,
      officialIdType: worker.officialIdType,
      officialIdCountry: worker.officialIdCountry,
      officialIdNumber: worker.officialIdNumber,
      officialIdDescription: worker.officialIdDescription,
      fiscalId: worker.fiscalId,
      capabilityDescription: worker.capabilityDescription,
      notes: worker.notes,
      canOperateMachinery: worker.canOperateMachinery,
      ...changes,
    });

    // The revision in the condition makes a concurrent edit fail instead of being overwritten.
    const changed = await tx.worker.updateMany({
      where: { workspaceId, id: workerId, revision: baseRevision },
      data: { ...checked, revision: { increment: 1 } },
    });
    if (changed.count !== 1) {
      throw new ConflictException("Worker revision is out of date.");
    }

    const updated = await this.findAccessibleWorker(workspaceId, workerId, access, tx);
    if (!updated) {
      throw new NotFoundException("Worker not found.");
    }
    return updated;
  }

  async archive(
    workspaceId: string,
    workerId: string,
    auth: AuthenticatedSessionContext,
    input: { baseRevision: number },
  ) {
    const access = await this.authorize(auth, workspaceId, "worker.update");
    const worker = await this.findAccessibleWorker(workspaceId, workerId, access);
    if (!worker) {
      throw new NotFoundException("Worker not found.");
    }
    if (worker.revision !== input.baseRevision) {
      throw new ConflictException("Worker revision is out of date.");
    }
    if (worker.archivedAt !== null) {
      throw new ConflictException("Worker is already archived.");
    }

    const archived = await this.prisma.worker.updateMany({
      where: {
        workspaceId,
        id: workerId,
        revision: input.baseRevision,
        archivedAt: null,
      },
      data: { archivedAt: new Date(), revision: { increment: 1 } },
    });
    if (archived.count !== 1) {
      throw new ConflictException("Worker revision is out of date.");
    }

    const updated = await this.findAccessibleWorker(workspaceId, workerId, access);
    if (!updated) {
      throw new NotFoundException("Worker not found.");
    }
    return this.toResponse(updated);
  }

  private async authorize(
    auth: AuthenticatedSessionContext,
    workspaceId: string,
    operationCode: "worker.consult" | "worker.create" | "worker.update",
  ): Promise<WorkspaceAccessContext> {
    const access = await this.workspaceService.assertWorkspaceAccess(auth, workspaceId);
    if (access.workspaceRole === "owner") {
      return access;
    }

    // Worker is workspace-scoped; the operation grant gates capability and availability scopes records.
    const grant = await this.prisma.accessGrant.findFirst({
      where: {
        workspaceId,
        membershipId: access.membershipId,
        operationCode,
      },
      select: { id: true },
    });
    if (!grant) {
      throw new ForbiddenException(`Missing '${operationCode}' permission.`);
    }
    return access;
  }

  private findAccessibleWorker(
    workspaceId: string,
    workerId: string,
    access: WorkspaceAccessContext,
    db: Prisma.TransactionClient = this.prisma,
  ) {
    if (access.workspaceRole === "owner") {
      return db.worker.findUnique({
        where: { workspaceId_id: { workspaceId, id: workerId } },
      });
    }
    return db.worker.findFirst({
      where: {
        workspaceId,
        id: workerId,
        availability: { some: { membershipId: access.membershipId } },
      },
    });
  }

  private toResponse(worker: Worker) {
    return WorkerResponseDto.schema.parse({
      ...worker,
      createdAt: worker.createdAt.toISOString(),
      updatedAt: worker.updatedAt.toISOString(),
      archivedAt: worker.archivedAt?.toISOString() ?? null,
    });
  }
}
