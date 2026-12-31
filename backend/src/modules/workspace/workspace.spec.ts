import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  UnauthorizedException,
} from "@nestjs/common";
import type { ConfigService } from "@nestjs/config";
import { describe, expect, it, vi } from "vitest";
import type { PrismaService } from "../../prisma/prisma.service";
import {
  DEFAULT_MANAGER_OPERATIONS,
  MANDATORY_MANAGER_OPERATIONS,
  OPERATION_CODES,
  PAIRED_FINANCIAL_CONSULT_OPERATIONS,
  validatePropertyOperationSet,
  type OperationCode,
} from "../auth/auth.permissions";
import type { AuthService } from "../auth/auth.service";
import type { AuthenticatedSessionContext } from "../auth/auth.types";
import { WorkspaceService } from "./workspace.service";

const WORKSPACE_ID = "11111111-1111-4111-8111-111111111111";
const OWNER_USER_ID = "22222222-2222-4222-8222-222222222222";
const MANAGER_USER_ID = "33333333-3333-4333-8333-333333333333";
const ADMIN_USER_ID = "44444444-4444-4444-8444-444444444444";
const MEMBERSHIP_ID = "55555555-5555-4555-8555-555555555555";
const PROPERTY_ID = "66666666-6666-4666-8666-666666666666";
const OTHER_PROPERTY_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const WORKER_ID = "77777777-7777-4777-8777-777777777777";
const INVITATION_ID = "88888888-8888-4888-8888-888888888888";

function createConfig(overrides: Record<string, string | undefined> = {}) {
  return { get: vi.fn((key: string) => overrides[key]) } as unknown as ConfigService;
}

function createAuth(
  userId: string,
  email: string,
  systemRole: "standard" | "technical_administrator" = "standard",
): AuthenticatedSessionContext {
  return {
    session: {
      id: "99999999-9999-4999-8999-999999999999",
      deviceLabel: null,
      lastValidatedAt: new Date("2026-12-23T10:00:00.000Z"),
      offlineExpiresAt: new Date("2026-12-30T10:00:00.000Z"),
      expiresAt: new Date("2027-01-22T10:00:00.000Z"),
    },
    user: {
      id: userId,
      name: "Test User",
      normalisedEmail: email,
      emailVerifiedAt: new Date("2026-12-01T10:00:00.000Z"),
      accountStatus: "active",
      systemRole,
    },
  };
}

function createAuthServiceMock(context?: AuthenticatedSessionContext) {
  return {
    authenticateBearerToken: vi
      .fn()
      .mockResolvedValue(context ?? createAuth(MANAGER_USER_ID, "mgr@olivetrack.es")),
    loadActiveMemberships: vi.fn().mockResolvedValue([]),
  } as unknown as AuthService;
}

const mail = {
  sendVerification: vi.fn(),
  sendPasswordReset: vi.fn(),
  sendInvitation: vi.fn(),
  sendAccountExists: vi.fn(),
} as never;

describe("WorkspaceService.assertWorkspaceAccess", () => {
  it("denies technical_administrator operational workspace access without querying memberships", async () => {
    const prisma = {
      workspaceMembership: { findUnique: vi.fn() },
    } as unknown as PrismaService;
    const service = new WorkspaceService(
      prisma,
      createConfig(),
      createAuthServiceMock(), mail);

    await expect(
      service.assertWorkspaceAccess(
        createAuth(ADMIN_USER_ID, "admin@olivetrack.es", "technical_administrator"),
        WORKSPACE_ID,
      ),
    ).rejects.toThrow(ForbiddenException);
    expect(prisma.workspaceMembership.findUnique).not.toHaveBeenCalled();
  });

  it("denies revoked memberships and pending workspaces", async () => {
    const revokedPrisma = {
      workspaceMembership: {
        findUnique: vi.fn().mockResolvedValue({
          id: MEMBERSHIP_ID,
          workspaceRole: "manager",
          accessStatus: "revoked",
          revokedAt: new Date(),
          workspace: { status: "active" },
        }),
      },
    } as unknown as PrismaService;

    await expect(
      new WorkspaceService(
        revokedPrisma,
        createConfig(),
        createAuthServiceMock(), mail).assertWorkspaceAccess(
        createAuth(MANAGER_USER_ID, "mgr@olivetrack.es"),
        WORKSPACE_ID,
      ),
    ).rejects.toThrow(ForbiddenException);

    const pendingWsPrisma = {
      workspaceMembership: {
        findUnique: vi.fn().mockResolvedValue({
          id: MEMBERSHIP_ID,
          workspaceRole: "owner",
          accessStatus: "active",
          revokedAt: null,
          workspace: { status: "pending" },
        }),
      },
    } as unknown as PrismaService;

    await expect(
      new WorkspaceService(
        pendingWsPrisma,
        createConfig(),
        createAuthServiceMock(), mail).assertWorkspaceAccess(
        createAuth(OWNER_USER_ID, "owner@olivetrack.es"),
        WORKSPACE_ID,
      ),
    ).rejects.toThrow(ForbiddenException);
  });

  it("enforces owner-only actions and property-scoped manager grants", async () => {
    const prisma = {
      workspaceMembership: {
        findUnique: vi.fn().mockResolvedValue({
          id: MEMBERSHIP_ID,
          workspaceRole: "manager",
          accessStatus: "active",
          revokedAt: null,
          workspace: { status: "active" },
        }),
      },
      accessGrant: {
        findUnique: vi
          .fn()
          .mockResolvedValueOnce({ id: "grant-1" })
          .mockResolvedValueOnce(null),
      },
    } as unknown as PrismaService;

    const service = new WorkspaceService(
      prisma,
      createConfig(),
      createAuthServiceMock(), mail);
    const mgr = createAuth(MANAGER_USER_ID, "mgr@olivetrack.es");

    await expect(
      service.assertWorkspaceAccess(mgr, WORKSPACE_ID, { ownerOnly: true }),
    ).rejects.toThrow(ForbiddenException);

    await expect(
      service.assertWorkspaceAccess(mgr, WORKSPACE_ID, {
        operationCode: "attendance.confirm",
      }),
    ).rejects.toThrow(ForbiddenException);

    const granted = await service.assertWorkspaceAccess(mgr, WORKSPACE_ID, {
      operationCode: "attendance.confirm",
      propertyId: PROPERTY_ID,
    });
    expect(granted.workspaceRole).toBe("manager");

    await expect(
      service.assertWorkspaceAccess(mgr, WORKSPACE_ID, {
        operationCode: "financial.entry",
        propertyId: PROPERTY_ID,
      }),
    ).rejects.toThrow(ForbiddenException);
  });
});

describe("Full permission matrix (Section 2.4)", () => {
  it.each(OPERATION_CODES)(
    "operation '%s': owner allowed; manager allowed only with grant on target property; revoked/admin/unscoped denied",
    async (operationCode: OperationCode) => {
      const ownerPrisma = {
        workspaceMembership: {
          findUnique: vi.fn().mockResolvedValue({
            id: MEMBERSHIP_ID,
            workspaceRole: "owner",
            accessStatus: "active",
            revokedAt: null,
            workspace: { status: "active" },
          }),
        },
        accessGrant: { findUnique: vi.fn() },
      } as unknown as PrismaService;
      const ownerService = new WorkspaceService(
        ownerPrisma,
        createConfig(),
        createAuthServiceMock(), mail);
      const ownerRes = await ownerService.assertWorkspaceAccess(
        createAuth(OWNER_USER_ID, "owner@olivetrack.es"),
        WORKSPACE_ID,
        { operationCode, propertyId: PROPERTY_ID },
      );
      expect(ownerRes.workspaceRole).toBe("owner");
      expect(ownerPrisma.accessGrant.findUnique).not.toHaveBeenCalled();

      const mgrPrisma = {
        workspaceMembership: {
          findUnique: vi.fn().mockResolvedValue({
            id: MEMBERSHIP_ID,
            workspaceRole: "manager",
            accessStatus: "active",
            revokedAt: null,
            workspace: { status: "active" },
          }),
        },
        accessGrant: {
          findUnique: vi.fn(
            async ({
              where,
            }: {
              where: {
                membershipId_operationCode_propertyId: {
                  propertyId: string;
                  operationCode: string;
                };
              };
            }) => {
              const key = where.membershipId_operationCode_propertyId;
              return key.propertyId === PROPERTY_ID &&
                key.operationCode === operationCode
                ? { id: "grant-ok" }
                : null;
            },
          ),
        },
      } as unknown as PrismaService;
      const mgrService = new WorkspaceService(
        mgrPrisma,
        createConfig(),
        createAuthServiceMock(), mail);
      const mgr = createAuth(MANAGER_USER_ID, "mgr@olivetrack.es");

      const allowed = await mgrService.assertWorkspaceAccess(mgr, WORKSPACE_ID, {
        operationCode,
        propertyId: PROPERTY_ID,
      });
      expect(allowed.workspaceRole).toBe("manager");

      await expect(
        mgrService.assertWorkspaceAccess(mgr, WORKSPACE_ID, {
          operationCode,
          propertyId: OTHER_PROPERTY_ID,
        }),
      ).rejects.toThrow(ForbiddenException);

      await expect(
        mgrService.assertWorkspaceAccess(mgr, WORKSPACE_ID, { operationCode }),
      ).rejects.toThrow(ForbiddenException);

      const adminPrisma = {
        workspaceMembership: { findUnique: vi.fn() },
      } as unknown as PrismaService;
      await expect(
        new WorkspaceService(
          adminPrisma,
          createConfig(),
          createAuthServiceMock(), mail).assertWorkspaceAccess(
          createAuth(ADMIN_USER_ID, "admin@olivetrack.es", "technical_administrator"),
          WORKSPACE_ID,
          { operationCode, propertyId: PROPERTY_ID },
        ),
      ).rejects.toThrow(ForbiddenException);
      expect(adminPrisma.workspaceMembership.findUnique).not.toHaveBeenCalled();

      const revokedPrisma = {
        workspaceMembership: {
          findUnique: vi.fn().mockResolvedValue({
            id: MEMBERSHIP_ID,
            workspaceRole: "manager",
            accessStatus: "revoked",
            revokedAt: new Date(),
            workspace: { status: "active" },
          }),
        },
      } as unknown as PrismaService;
      await expect(
        new WorkspaceService(
          revokedPrisma,
          createConfig(),
          createAuthServiceMock(), mail).assertWorkspaceAccess(mgr, WORKSPACE_ID, {
          operationCode,
          propertyId: PROPERTY_ID,
        }),
      ).rejects.toThrow(ForbiddenException);
    },
  );

  it("enforces default-on vs default-off split across all 42 operations", () => {
    const defaults = new Set(DEFAULT_MANAGER_OPERATIONS);
    const nonDefaults = OPERATION_CODES.filter((op) => !defaults.has(op));
    expect(DEFAULT_MANAGER_OPERATIONS.length + nonDefaults.length).toBe(
      OPERATION_CODES.length,
    );
    expect(validatePropertyOperationSet(DEFAULT_MANAGER_OPERATIONS).ok).toBe(true);
    for (const mandatory of MANDATORY_MANAGER_OPERATIONS) {
      expect(defaults.has(mandatory)).toBe(true);
    }
    for (const paired of PAIRED_FINANCIAL_CONSULT_OPERATIONS) {
      expect(defaults.has(paired)).toBe(false);
    }
  });

  it("rejects every partial subset of paired financial consultation grants", () => {
    const [a, b, c] = PAIRED_FINANCIAL_CONSULT_OPERATIONS;
    const partials: OperationCode[][] = [
      [a],
      [b],
      [c],
      [a, b],
      [a, c],
      [b, c],
    ];
    for (const subset of partials) {
      expect(
        validatePropertyOperationSet([...MANDATORY_MANAGER_OPERATIONS, ...subset])
          .ok,
      ).toBe(false);
    }
    expect(
      validatePropertyOperationSet([
        ...MANDATORY_MANAGER_OPERATIONS,
        ...PAIRED_FINANCIAL_CONSULT_OPERATIONS,
      ]).ok,
    ).toBe(true);
  });

  it.each(
    OPERATION_CODES.filter(
      (op) =>
        !MANDATORY_MANAGER_OPERATIONS.includes(op) &&
        !PAIRED_FINANCIAL_CONSULT_OPERATIONS.includes(op),
    ),
  )("allows independently toggling '%s'", (operationCode: OperationCode) => {
    expect(
      validatePropertyOperationSet([...MANDATORY_MANAGER_OPERATIONS, operationCode])
        .ok,
    ).toBe(true);
    expect(
      validatePropertyOperationSet(
        OPERATION_CODES.filter((code) => code !== operationCode),
      ).ok,
    ).toBe(true);
  });
});

describe("WorkspaceService invitations & grants", () => {
  it("rejects creating invitations targeting archived or foreign properties/workers", async () => {
    const prisma = {
      property: { findMany: vi.fn().mockResolvedValue([]) },
      worker: { findMany: vi.fn().mockResolvedValue([]) },
    } as unknown as PrismaService;

    const service = new WorkspaceService(
      prisma,
      createConfig(),
      createAuthServiceMock(), mail);

    await expect(
      service.createInvitation(WORKSPACE_ID, OWNER_USER_ID, {
        recipientEmail: "newmgr@olivetrack.es",
        initialGrants: {
          propertyGrants: [
            {
              propertyId: PROPERTY_ID,
              operationCodes: [...DEFAULT_MANAGER_OPERATIONS],
            },
          ],
          workerIds: [WORKER_ID],
        },
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it("rejects wrong-account acceptance and marks expired invitations as expired", async () => {
    const baseInvitation = {
      id: INVITATION_ID,
      workspaceId: WORKSPACE_ID,
      recipientEmail: "intended@olivetrack.es",
      invitationStatus: "pending",
      expiresAt: new Date(Date.now() + 60_000),
      initialGrants: {
        propertyGrants: [
          {
            propertyId: PROPERTY_ID,
            operationCodes: [...DEFAULT_MANAGER_OPERATIONS],
          },
        ],
        workerIds: [],
      },
      workspace: { status: "active" },
      invitedByMembership: { accessStatus: "active", workspaceRole: "owner" },
    };

    const wrongAccountPrisma = {
      managerInvitationToken: {
        findUnique: vi.fn().mockResolvedValue({ invitation: baseInvitation }),
      },
    } as unknown as PrismaService;

    const wrongAccountService = new WorkspaceService(
      wrongAccountPrisma,
      createConfig(),
      createAuthServiceMock(createAuth(MANAGER_USER_ID, "other@olivetrack.es")), mail);

    await expect(
      wrongAccountService.acceptInvitation(
        { token: "0123456789abcdef0123456789abcdef" },
        "Bearer valid-token",
      ),
    ).rejects.toThrow(ForbiddenException);

    const expiredPrisma = {
      managerInvitationToken: {
        findUnique: vi.fn().mockResolvedValue({
          invitation: {
            ...baseInvitation,
            expiresAt: new Date(Date.now() - 1_000),
          },
        }),
      },
      managerInvitation: {
        updateMany: vi.fn().mockResolvedValue({ count: 1 }),
      },
    } as unknown as PrismaService;

    const expiredService = new WorkspaceService(
      expiredPrisma,
      createConfig(),
      createAuthServiceMock(createAuth(MANAGER_USER_ID, "intended@olivetrack.es")), mail);

    await expect(
      expiredService.acceptInvitation(
        { token: "0123456789abcdef0123456789abcdef" },
        "Bearer valid-token",
      ),
    ).rejects.toThrow(UnauthorizedException);
    expect(expiredPrisma.managerInvitation.updateMany).toHaveBeenCalled();
  });

  it("re-validates targets at acceptance time if a property became archived", async () => {
    const prisma = {
      managerInvitationToken: {
        findUnique: vi.fn().mockResolvedValue({
          invitation: {
            id: INVITATION_ID,
            workspaceId: WORKSPACE_ID,
            recipientEmail: "intended@olivetrack.es",
            invitationStatus: "pending",
            expiresAt: new Date(Date.now() + 60_000),
            initialGrants: {
              propertyGrants: [
                {
                  propertyId: PROPERTY_ID,
                  operationCodes: [...DEFAULT_MANAGER_OPERATIONS],
                },
              ],
              workerIds: [],
            },
            workspace: { status: "active" },
            invitedByMembership: { accessStatus: "active", workspaceRole: "owner" },
          },
        }),
      },
      property: { findMany: vi.fn().mockResolvedValue([]) },
    } as unknown as PrismaService;

    const service = new WorkspaceService(
      prisma,
      createConfig(),
      createAuthServiceMock(createAuth(MANAGER_USER_ID, "intended@olivetrack.es")), mail);

    await expect(
      service.acceptInvitation(
        { token: "0123456789abcdef0123456789abcdef" },
        "Bearer valid-token",
      ),
    ).rejects.toThrow(ConflictException);
  });

  it("blocks removing mandatory insurance or revoking the workspace owner", async () => {
    const managerPrisma = {
      workspaceMembership: {
        findUnique: vi.fn().mockResolvedValue({
          id: MEMBERSHIP_ID,
          workspaceRole: "manager",
          accessStatus: "active",
        }),
      },
    } as unknown as PrismaService;

    await expect(
      new WorkspaceService(
        managerPrisma,
        createConfig(),
        createAuthServiceMock(), mail).replacePropertyGrants(WORKSPACE_ID, MEMBERSHIP_ID, PROPERTY_ID, {
        operationCodes: ["property.consult"],
      }),
    ).rejects.toThrow(BadRequestException);

    const ownerTx = {
      workspaceMembership: {
        findUnique: vi.fn().mockResolvedValue({
          id: MEMBERSHIP_ID,
          workspaceRole: "owner",
          accessStatus: "active",
          user: { normalisedEmail: "owner@olivetrack.es" },
        }),
      },
    };
    const ownerPrisma = {
      $transaction: vi.fn(async (fn: (t: typeof ownerTx) => Promise<unknown>) =>
        fn(ownerTx),
      ),
    } as unknown as PrismaService;

    await expect(
      new WorkspaceService(
        ownerPrisma,
        createConfig(),
        createAuthServiceMock(), mail).revokeMembership(WORKSPACE_ID, MEMBERSHIP_ID),
    ).rejects.toThrow(ForbiddenException);
  });
});

describe("Duplicate invitation, resend & revocation bypass fixes", () => {
  it("cancels existing pending invitations before creating a new one", async () => {
    const tx = {
      managerInvitation: {
        updateMany: vi.fn().mockResolvedValue({ count: 1 }),
        create: vi.fn().mockResolvedValue({
          id: INVITATION_ID,
          workspaceId: WORKSPACE_ID,
          recipientEmail: "m@x.es",
          invitationStatus: "pending",
          expiresAt: new Date(Date.now() + 86_400_000),
          createdAt: new Date(),
        }),
      },
      managerInvitationToken: { create: vi.fn().mockResolvedValue({}) },
    };
    const prisma = {
      property: { findMany: vi.fn().mockResolvedValue([{ id: PROPERTY_ID }]) },
      worker: { findMany: vi.fn().mockResolvedValue([]) },
      user: { findUnique: vi.fn().mockResolvedValue(null) },
      $transaction: vi.fn(async (fn: (t: typeof tx) => Promise<unknown>) => fn(tx)),
    } as unknown as PrismaService;

    await new WorkspaceService(
      prisma,
      createConfig(),
      createAuthServiceMock(), mail).createInvitation(WORKSPACE_ID, OWNER_USER_ID, {
      recipientEmail: "m@x.es",
      initialGrants: {
        propertyGrants: [
          {
            propertyId: PROPERTY_ID,
            operationCodes: [...DEFAULT_MANAGER_OPERATIONS],
          },
        ],
        workerIds: [],
      },
    });

    expect(tx.managerInvitation.updateMany).toHaveBeenCalledWith({
      where: {
        workspaceId: WORKSPACE_ID,
        recipientEmail: "m@x.es",
        invitationStatus: "pending",
      },
      data: {
        invitationStatus: "revoked",
        revision: { increment: 1 },
      },
    });
  });

  it("revokes pending invitations for the manager email inside revokeMembership transaction", async () => {
    const tx = {
      workspaceMembership: {
        findUnique: vi.fn().mockResolvedValue({
          id: MEMBERSHIP_ID,
          workspaceRole: "manager",
          accessStatus: "active",
          user: { normalisedEmail: "m@x.es" },
        }),
        update: vi.fn().mockResolvedValue({
          id: MEMBERSHIP_ID,
          workspaceId: WORKSPACE_ID,
          accessStatus: "revoked",
          revokedAt: new Date(),
          revision: 2,
        }),
      },
      managerInvitation: {
        updateMany: vi.fn().mockResolvedValue({ count: 1 }),
      },
    };
    const prisma = {
      $transaction: vi.fn(async (fn: (t: typeof tx) => Promise<unknown>) => fn(tx)),
    } as unknown as PrismaService;

    await new WorkspaceService(
      prisma,
      createConfig(),
      createAuthServiceMock(), mail).revokeMembership(WORKSPACE_ID, MEMBERSHIP_ID);

    expect(tx.managerInvitation.updateMany).toHaveBeenCalledWith({
      where: {
        workspaceId: WORKSPACE_ID,
        recipientEmail: "m@x.es",
        invitationStatus: "pending",
      },
      data: {
        invitationStatus: "revoked",
        revision: { increment: 1 },
      },
    });
  });

  it("cancels competing pending invitations when accepting an invitation", async () => {
    const tx = {
      workspaceMembership: {
        findUnique: vi.fn().mockResolvedValue(null),
        create: vi.fn().mockResolvedValue({
          id: MEMBERSHIP_ID,
          workspaceId: WORKSPACE_ID,
          userId: MANAGER_USER_ID,
          workspaceRole: "manager",
          accessStatus: "active",
        }),
      },
      accessGrant: { createMany: vi.fn().mockResolvedValue({ count: 18 }) },
      workerAvailability: { createMany: vi.fn().mockResolvedValue({ count: 0 }) },
      managerInvitation: {
        updateMany: vi.fn().mockResolvedValue({ count: 1 }),
      },
    };
    const prisma = {
      managerInvitationToken: {
        findUnique: vi.fn().mockResolvedValue({
          invitation: {
            id: INVITATION_ID,
            workspaceId: WORKSPACE_ID,
            recipientEmail: "m@x.es",
            invitationStatus: "pending",
            expiresAt: new Date(Date.now() + 60_000),
            initialGrants: {
              propertyGrants: [
                {
                  propertyId: PROPERTY_ID,
                  operationCodes: [...DEFAULT_MANAGER_OPERATIONS],
                },
              ],
              workerIds: [],
            },
            workspace: { status: "active" },
            invitedByMembership: { accessStatus: "active", workspaceRole: "owner" },
          },
        }),
      },
      property: { findMany: vi.fn().mockResolvedValue([{ id: PROPERTY_ID }]) },
      $transaction: vi.fn(async (fn: (t: typeof tx) => Promise<unknown>) => fn(tx)),
    } as unknown as PrismaService;

    await new WorkspaceService(
      prisma,
      createConfig(),
      createAuthServiceMock(createAuth(MANAGER_USER_ID, "m@x.es")), mail).acceptInvitation(
      { token: "0123456789abcdef0123456789abcdef" },
      "Bearer valid-token",
    );

    expect(tx.managerInvitation.updateMany).toHaveBeenNthCalledWith(2, {
      where: {
        workspaceId: WORKSPACE_ID,
        recipientEmail: "m@x.es",
        id: { not: INVITATION_ID },
        invitationStatus: "pending",
      },
      data: {
        invitationStatus: "revoked",
        revision: { increment: 1 },
      },
    });
  });

  it("resends expired or pending invitations by rotating token and rejects revoked/accepted ones", async () => {
    const expiredInvite = {
      id: INVITATION_ID,
      workspaceId: WORKSPACE_ID,
      recipientEmail: "m@x.es",
      invitationStatus: "expired",
      initialGrants: {
        propertyGrants: [
          {
            propertyId: PROPERTY_ID,
            operationCodes: [...DEFAULT_MANAGER_OPERATIONS],
          },
        ],
        workerIds: [],
      },
    };
    const tx = {
      managerInvitation: {
        updateMany: vi.fn().mockResolvedValue({ count: 1 }),
        findUniqueOrThrow: vi.fn().mockResolvedValue({
          id: INVITATION_ID,
          workspaceId: WORKSPACE_ID,
          recipientEmail: "m@x.es",
          invitationStatus: "pending",
          expiresAt: new Date(Date.now() + 86_400_000),
          revision: 2,
        }),
      },
      managerInvitationToken: {
        deleteMany: vi.fn().mockResolvedValue({ count: 1 }),
        create: vi.fn().mockResolvedValue({}),
      },
    };
    const prisma = {
      managerInvitation: {
        findUnique: vi.fn().mockResolvedValue(expiredInvite),
      },
      user: { findUnique: vi.fn().mockResolvedValue(null) },
      property: { findMany: vi.fn().mockResolvedValue([{ id: PROPERTY_ID }]) },
      $transaction: vi.fn(async (fn: (t: typeof tx) => Promise<unknown>) => fn(tx)),
    } as unknown as PrismaService;

    const res = await new WorkspaceService(
      prisma,
      createConfig({ NODE_ENV: "development", AUTH_DEV_EXPOSE_TOKENS: "true" }),
      createAuthServiceMock(), mail).resendInvitation(WORKSPACE_ID, INVITATION_ID);

    expect(res.invitationStatus).toBe("pending");
    expect(typeof res.devToken).toBe("string");
    expect(tx.managerInvitationToken.deleteMany).toHaveBeenCalledWith({
      where: { workspaceId: WORKSPACE_ID, invitationId: INVITATION_ID },
    });
    expect(tx.managerInvitationToken.create).toHaveBeenCalledTimes(1);

    for (const status of ["revoked", "accepted"] as const) {
      const blockedPrisma = {
        managerInvitation: {
          findUnique: vi.fn().mockResolvedValue({
            ...expiredInvite,
            invitationStatus: status,
          }),
        },
      } as unknown as PrismaService;

      await expect(
        new WorkspaceService(
          blockedPrisma,
          createConfig(),
          createAuthServiceMock(), mail).resendInvitation(WORKSPACE_ID, INVITATION_ID),
      ).rejects.toThrow(ConflictException);
    }
  });
});

describe("Invitation for an email with a pending account", () => {
  it("activates the pending account with the invitee's own details", async () => {
    const user = { id: MANAGER_USER_ID, name: "M", normalisedEmail: "m@x.es" };
    const tx = {
      user: {
        create: vi.fn(),
        updateMany: vi.fn().mockResolvedValue({ count: 1 }),
        findUniqueOrThrow: vi.fn().mockResolvedValue(user),
      },
      userCredential: { upsert: vi.fn() },
      authChallenge: { updateMany: vi.fn() },
      workspaceMembership: { create: vi.fn().mockResolvedValue({ id: MEMBERSHIP_ID }) },
      accessGrant: { createMany: vi.fn() },
      workerAvailability: { createMany: vi.fn() },
      managerInvitation: { updateMany: vi.fn().mockResolvedValue({ count: 1 }) },
      authSession: {
        create: vi.fn().mockResolvedValue({
          expiresAt: new Date(Date.now() + 60_000),
          lastValidatedAt: new Date(),
          offlineExpiresAt: new Date(Date.now() + 60_000),
        }),
      },
    };
    const prisma = {
      managerInvitationToken: {
        findUnique: vi.fn().mockResolvedValue({
          invitation: {
            id: INVITATION_ID,
            workspaceId: WORKSPACE_ID,
            recipientEmail: "m@x.es",
            invitationStatus: "pending",
            expiresAt: new Date(Date.now() + 60_000),
            initialGrants: { propertyGrants: [{ propertyId: PROPERTY_ID }] },
            workspace: { status: "active" },
            invitedByMembership: { accessStatus: "active", workspaceRole: "owner" },
          },
        }),
      },
      user: {
        findUnique: vi.fn().mockResolvedValue({ id: MANAGER_USER_ID, accountStatus: "pending" }),
      },
      property: { findMany: vi.fn().mockResolvedValue([{ id: PROPERTY_ID }]) },
      $transaction: vi.fn(async (fn: (t: typeof tx) => Promise<unknown>) => fn(tx)),
    } as unknown as PrismaService;

    await new WorkspaceService(prisma, createConfig(), createAuthServiceMock(), mail).acceptInvitation({
      token: "0123456789abcdef0123456789abcdef",
      name: "M",
      password: "ManagerSecret1",
    });

    expect(tx.user.create).not.toHaveBeenCalled();
    expect(tx.userCredential.upsert).toHaveBeenCalledTimes(1);
    expect(tx.authChallenge.updateMany).toHaveBeenCalledTimes(1);
  });
});
