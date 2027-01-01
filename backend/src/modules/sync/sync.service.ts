import { createHash } from "node:crypto";
import { HttpException, Inject, Injectable } from "@nestjs/common";
import {
  p5WorkerCreateSchema,
  type SyncPushOperation,
  type SyncPushOperationOutcome,
  type SyncPushRequest,
} from "@app/shared";
import { Prisma, type SyncOperationOutcome } from "@prisma/client";
import { PrismaService } from "../../prisma/prisma.service";
import type { AuthenticatedSessionContext } from "../auth/auth.types";
import { WorkerService } from "../worker/worker.service";

const RETENTION_DAYS = 90;
const DAY_MS = 24 * 60 * 60 * 1000;

/** A final business rejection: it is stored, so a retry gets the same answer. */
class Rejection extends Error {
  constructor(
    readonly status: "rejected" | "conflict",
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

/** Applies one operation inside the transaction and returns the new revision. */
type Apply = (tx: Prisma.TransactionClient) => Promise<number>;

interface Context {
  workspaceId: string;
  auth: AuthenticatedSessionContext;
  request: SyncPushRequest;
}

@Injectable()
export class SyncService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(WorkerService) private readonly workers: WorkerService,
  ) {}

  async push(workspaceId: string, auth: AuthenticatedSessionContext, request: SyncPushRequest) {
    const context: Context = { workspaceId, auth, request };
    const outcomes: SyncPushOperationOutcome[] = [];
    // One at a time, so that every operation sees what its dependencies wrote.
    for (const operation of orderByDependencies(request.operations)) {
      outcomes.push(await this.process(context, operation));
    }
    return {
      serverTime: new Date().toISOString(),
      payloadVersion: request.payloadVersion,
      outcomes,
    };
  }

  private async process(
    context: Context,
    operation: SyncPushOperation,
  ): Promise<SyncPushOperationOutcome> {
    const replay = await this.findReplay(context, operation);
    if (replay) return replay;

    // The next three answers are NOT stored: the same operation may succeed when sent again.
    if (!(await this.dependenciesAccepted(context.workspaceId, operation))) {
      return answer(operation, "rejected", "DEPENDENCY_NOT_ACCEPTED", "A dependency has not been accepted.");
    }
    if (operation.entityType !== "worker" || operation.operationKind !== "create") {
      return answer(operation, "rejected", "UNSUPPORTED_OPERATION", "This operation cannot be synchronised yet.");
    }

    try {
      const apply = await this.prepareWorkerCreate(context, operation);
      // The change and its outcome are committed together or not at all.
      const revision = await this.prisma.$transaction(async (tx) => {
        const result = await apply(tx);
        await tx.syncOperationOutcome.create({
          data: this.outcomeRow(context, operation, "accepted", result, null),
        });
        return result;
      });
      return answer(operation, "accepted", null, null, revision);
    } catch (error) {
      return this.handleFailure(context, operation, error);
    }
  }

  private async prepareWorkerCreate(context: Context, operation: SyncPushOperation): Promise<Apply> {
    const access = await this.workers.authorizeCreate(context.auth, context.workspaceId);
    const input = p5WorkerCreateSchema.safeParse(operation.payload);
    if (!input.success || operation.baseRevision !== null) {
      throw new Rejection("rejected", "INVALID_PAYLOAD", "The worker data is not valid.");
    }
    return async (tx) => {
      const worker = await this.workers.createWithin(
        tx,
        access,
        context.auth.user.id,
        input.data,
        operation.entityId,
      );
      return worker.revision;
    };
  }

  private async handleFailure(
    context: Context,
    operation: SyncPushOperation,
    error: unknown,
  ): Promise<SyncPushOperationOutcome> {
    const rejection = toRejection(error);
    // Anything else (database down, bug) fails the request and stores nothing.
    if (!rejection) throw error;

    // A simultaneous retry may have committed this same operation first.
    const replay = await this.findReplay(context, operation);
    if (replay) return replay;

    try {
      await this.prisma.syncOperationOutcome.create({
        data: this.outcomeRow(context, operation, rejection.status, null, rejection.code),
      });
    } catch (storeError) {
      const winner = await this.findReplay(context, operation);
      if (winner) return winner;
      throw storeError;
    }
    return answer(operation, rejection.status, rejection.code, rejection.message);
  }

  /** The stored answer for an operation id that was already processed. */
  private async findReplay(
    context: Context,
    operation: SyncPushOperation,
  ): Promise<SyncPushOperationOutcome | null> {
    const stored: SyncOperationOutcome | null = await this.prisma.syncOperationOutcome.findUnique({
      where: {
        workspaceId_operationId: {
          workspaceId: context.workspaceId,
          operationId: operation.operationId,
        },
      },
    });
    if (!stored) return null;

    const sameRequest =
      stored.originUserId === context.auth.user.id &&
      stored.requestFingerprint === fingerprint(operation);
    if (!sameRequest) {
      return answer(operation, "rejected", "OPERATION_ID_REUSED", "This operation id was used for something else.");
    }
    return answer(operation, stored.outcomeStatus, stored.errorCode, null, stored.resultRevision);
  }

  private async dependenciesAccepted(workspaceId: string, operation: SyncPushOperation) {
    const ids = [...new Set(operation.dependsOn)];
    if (ids.length === 0) return true;
    const accepted = await this.prisma.syncOperationOutcome.count({
      where: { workspaceId, operationId: { in: ids }, outcomeStatus: "accepted" },
    });
    return accepted === ids.length;
  }

  private outcomeRow(
    context: Context,
    operation: SyncPushOperation,
    outcomeStatus: "accepted" | "rejected" | "conflict",
    resultRevision: number | null,
    errorCode: string | null,
  ) {
    const processedAt = new Date();
    return {
      workspaceId: context.workspaceId,
      operationId: operation.operationId,
      originUserId: context.auth.user.id,
      entityType: operation.entityType,
      entityId: operation.entityId,
      operationKind: operation.operationKind,
      requestFingerprint: fingerprint(operation),
      clientVersion: context.request.clientVersion,
      payloadVersion: context.request.payloadVersion,
      outcomeStatus,
      resultRevision,
      errorCode,
      processedAt,
      // The database requires exactly 90 days.
      expiresAt: new Date(processedAt.getTime() + RETENTION_DAYS * DAY_MS),
    };
  }
}

function toRejection(error: unknown): Rejection | null {
  if (error instanceof Rejection) return error;
  if (error instanceof HttpException && error.getStatus() === 403) {
    return new Rejection("rejected", "FORBIDDEN", error.message);
  }
  if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
    return new Rejection("conflict", "ENTITY_ALREADY_EXISTS", "A record with this id already exists.");
  }
  return null;
}

function answer(
  operation: SyncPushOperation,
  outcomeStatus: "accepted" | "rejected" | "conflict",
  errorCode: string | null,
  errorMessage: string | null,
  resultRevision: number | null = null,
): SyncPushOperationOutcome {
  return {
    operationId: operation.operationId,
    entityType: operation.entityType,
    entityId: operation.entityId,
    outcomeStatus,
    resultRevision,
    errorCode,
    errorMessage,
    acceptedSnapshot: null,
  };
}

/** Dependencies before dependants. The order of unrelated operations is kept. */
export function orderByDependencies(operations: SyncPushOperation[]): SyncPushOperation[] {
  const byId = new Map(operations.map((operation) => [operation.operationId, operation]));
  const seen = new Set<string>();
  const ordered: SyncPushOperation[] = [];
  const visit = (operation: SyncPushOperation) => {
    if (seen.has(operation.operationId)) return;
    seen.add(operation.operationId);
    for (const id of operation.dependsOn) {
      const dependency = byId.get(id);
      if (dependency) visit(dependency);
    }
    ordered.push(operation);
  };
  operations.forEach(visit);
  return ordered;
}

/** Same content gives the same digest, whatever the order of the JSON keys. */
export function fingerprint(operation: SyncPushOperation): string {
  const canonical = (value: unknown): unknown => {
    if (Array.isArray(value)) return value.map(canonical);
    if (value === null || typeof value !== "object") return value;
    return Object.fromEntries(
      Object.entries(value)
        .sort(([a], [b]) => (a < b ? -1 : 1))
        .map(([key, item]) => [key, canonical(item)]),
    );
  };
  return createHash("sha256").update(JSON.stringify(canonical(operation))).digest("hex");
}
