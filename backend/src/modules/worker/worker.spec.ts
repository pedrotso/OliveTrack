import { ConflictException, ForbiddenException, NotFoundException } from "@nestjs/common";
import type { Worker } from "@prisma/client";
import { describe, expect, it, vi } from "vitest";
import type { PrismaService } from "../../prisma/prisma.service";
import type { AuthenticatedSessionContext } from "../auth/auth.types";
import type { WorkspaceService } from "../workspace/workspace.service";
import { WorkerService } from "./worker.service";

const WORKSPACE_ID = "11111111-1111-4111-8111-111111111111";
const WORKER_ID = "22222222-2222-4222-8222-222222222222";
const USER_ID = "33333333-3333-4333-8333-333333333333";
const MEMBERSHIP_ID = "44444444-4444-4444-8444-444444444444";

function createAuth(): AuthenticatedSessionContext {
  const now = new Date("2026-12-29T10:00:00.000Z");
  return {
    session: {
      id: "55555555-5555-4555-8555-555555555555",
      deviceLabel: null,
      lastValidatedAt: now,
      offlineExpiresAt: now,
      expiresAt: now,
    },
    user: {
      id: USER_ID,
      name: "Manager",
      normalisedEmail: "manager@example.test",
      emailVerifiedAt: now,
      accountStatus: "active",
      systemRole: "standard",
    },
  };
}

function worker(overrides: Partial<Worker> = {}): Worker {
  const now = new Date("2026-12-29T10:00:00.000Z");
  return {
    id: WORKER_ID,
    workspaceId: WORKSPACE_ID,
    createdByUserId: USER_ID,
    fullName: "Ana Worker",
    telephone: "+34000000000",
    officialIdType: "other",
    officialIdCountry: "ES",
    officialIdNumber: "X0000000",
    officialIdDescription: "Passport",
    fiscalId: null,
    capabilityDescription: null,
    notes: "Has seasonal availability",
    archivedAt: null,
    canOperateMachinery: false,
    createdAt: now,
    updatedAt: now,
    revision: 1,
    ...overrides,
  };
}

function createService({
  role = "manager",
  operationGrant = true,
  findMany = vi.fn().mockResolvedValue([]),
  findFirst = vi.fn().mockResolvedValue(worker()),
  findUnique = vi.fn().mockResolvedValue(worker()),
  create = vi.fn().mockResolvedValue(worker()),
  updateMany = vi.fn().mockResolvedValue({ count: 1 }),
  transaction,
}: {
  role?: "owner" | "manager";
  operationGrant?: boolean;
  findMany?: ReturnType<typeof vi.fn>;
  findFirst?: ReturnType<typeof vi.fn>;
  findUnique?: ReturnType<typeof vi.fn>;
  create?: ReturnType<typeof vi.fn>;
  updateMany?: ReturnType<typeof vi.fn>;
  transaction?: (callback: (tx: object) => Promise<unknown>) => Promise<unknown>;
} = {}) {
  const tx = {
    worker: { create, findFirst, findUnique, updateMany },
    workerAvailability: { create: vi.fn().mockResolvedValue({}) },
  };
  const prisma = {
    accessGrant: {
      findFirst: vi.fn().mockResolvedValue(operationGrant ? { id: "grant" } : null),
    },
    worker: { findMany, findFirst, findUnique, updateMany },
    $transaction: transaction ?? (async (callback) => callback(tx)),
  } as unknown as PrismaService;
  const workspaceService = {
    assertWorkspaceAccess: vi.fn().mockResolvedValue({
      workspaceId: WORKSPACE_ID,
      membershipId: MEMBERSHIP_ID,
      workspaceRole: role,
    }),
  } as unknown as WorkspaceService;

  return {
    service: new WorkerService(prisma, workspaceService),
    prisma,
    tx,
  };
}

const createInput = {
  fullName: "Ana Worker",
  telephone: "+34000000000",
  officialIdType: "other" as const,
  officialIdCountry: "ES",
  officialIdNumber: "X0000000",
  officialIdDescription: "Passport",
  fiscalId: null,
  capabilityDescription: null,
  notes: "Has seasonal availability",
  canOperateMachinery: false,
};

describe("WorkerService", () => {
  it("limits manager reads to assigned workers and returns notes only through the authorized profile", async () => {
    const row = worker();
    const findMany = vi.fn().mockResolvedValue([row]);
    const { service, prisma } = createService({ findMany });

    const result = await service.list(WORKSPACE_ID, createAuth());

    expect(prisma.accessGrant.findFirst).toHaveBeenCalledWith({
      where: {
        workspaceId: WORKSPACE_ID,
        membershipId: MEMBERSHIP_ID,
        operationCode: "worker.consult",
      },
      select: { id: true },
    });
    expect(findMany).toHaveBeenCalledWith({
      where: {
        workspaceId: WORKSPACE_ID,
        availability: { some: { membershipId: MEMBERSHIP_ID } },
      },
      orderBy: [{ fullName: "asc" }, { id: "asc" }],
    });
    expect(result[0].notes).toBe("Has seasonal availability");
  });

  it("denies managers without the operation grant", async () => {
    const findMany = vi.fn();
    const { service } = createService({ operationGrant: false, findMany });

    await expect(service.list(WORKSPACE_ID, createAuth())).rejects.toThrow(
      ForbiddenException,
    );
    expect(findMany).not.toHaveBeenCalled();
  });

  it("hides workers not explicitly available to the manager", async () => {
    const findFirst = vi.fn().mockResolvedValue(null);
    const { service } = createService({ findFirst });

    await expect(service.get(WORKSPACE_ID, WORKER_ID, createAuth())).rejects.toThrow(
      NotFoundException,
    );
    expect(findFirst).toHaveBeenCalledWith({
      where: {
        workspaceId: WORKSPACE_ID,
        id: WORKER_ID,
        availability: { some: { membershipId: MEMBERSHIP_ID } },
      },
    });
  });

  it("creates a worker transactionally and assigns it to the creating manager", async () => {
    const create = vi.fn().mockResolvedValue(worker());
    const { service, tx } = createService({ create });

    const result = await service.create(WORKSPACE_ID, createAuth(), createInput);

    expect(create).toHaveBeenCalledWith({
      data: { workspaceId: WORKSPACE_ID, createdByUserId: USER_ID, ...createInput },
    });
    expect(tx.workerAvailability.create).toHaveBeenCalledWith({
      data: { workspaceId: WORKSPACE_ID, membershipId: MEMBERSHIP_ID, workerId: WORKER_ID },
    });
    expect(result.notes).toBe(createInput.notes);
  });

  it("rejects stale edits and increments the revision for accepted edits", async () => {
    const findFirst = vi
      .fn()
      .mockResolvedValueOnce(worker())
      .mockResolvedValueOnce(worker())
      .mockResolvedValueOnce(worker({ notes: "Updated note", revision: 2 }));
    const updateMany = vi.fn().mockResolvedValue({ count: 1 });
    const { service } = createService({ findFirst, updateMany });

    await expect(
      service.update(WORKSPACE_ID, WORKER_ID, createAuth(), {
        baseRevision: 0,
        notes: "Updated note",
      }),
    ).rejects.toThrow(ConflictException);
    expect(updateMany).not.toHaveBeenCalled();

    const result = await service.update(WORKSPACE_ID, WORKER_ID, createAuth(), {
      baseRevision: 1,
      notes: "Updated note",
    });
    expect(updateMany).toHaveBeenCalledWith({
      where: { workspaceId: WORKSPACE_ID, id: WORKER_ID, revision: 1 },
      data: {
        fullName: "Ana Worker",
        telephone: "+34000000000",
        officialIdType: "other",
        officialIdCountry: "ES",
        officialIdNumber: "X0000000",
        officialIdDescription: "Passport",
        fiscalId: null,
        capabilityDescription: null,
        notes: "Updated note",
        canOperateMachinery: false,
        revision: { increment: 1 },
      },
    });
    expect(result.revision).toBe(2);
    expect(result.notes).toBe("Updated note");
  });

  it("archives without deleting history and increments the revision", async () => {
    const findFirst = vi.fn().mockResolvedValueOnce(worker()).mockResolvedValueOnce(
      worker({ archivedAt: new Date("2026-12-29T11:00:00.000Z"), revision: 2 }),
    );
    const updateMany = vi.fn().mockResolvedValue({ count: 1 });
    const { service } = createService({ findFirst, updateMany });

    const result = await service.archive(WORKSPACE_ID, WORKER_ID, createAuth(), {
      baseRevision: 1,
    });

    expect(updateMany).toHaveBeenCalledWith({
      where: {
        workspaceId: WORKSPACE_ID,
        id: WORKER_ID,
        revision: 1,
        archivedAt: null,
      },
      data: { archivedAt: expect.any(Date), revision: { increment: 1 } },
    });
    expect(result.archivedAt).toBe("2026-12-29T11:00:00.000Z");
  });
});
