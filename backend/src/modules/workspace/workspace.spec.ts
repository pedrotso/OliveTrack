import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  UnauthorizedException,
} from "@nestjs/common";
import type { ConfigService } from "@nestjs/config";
import { describe, expect, it, vi } from "vitest";
import type { PrismaService } from "../../prisma/prisma.service";
import { DEFAULT_MANAGER_OPERATIONS } from "../auth/auth.permissions";
import type { AuthService } from "../auth/auth.service";
import type { AuthenticatedSessionContext } from "../auth/auth.types";
import { WorkspaceService } from "./workspace.service";

const WORKSPACE_ID = "11111111-1111-4111-8111-111111111111";
const OWNER_USER_ID = "22222222-2222-4222-8222-222222222222";
const MANAGER_USER_ID = "33333333-3333-4333-8333-333333333333";
const ADMIN_USER_ID = "44444444-4444-4444-8444-444444444444";
const MEMBERSHIP_ID = "55555555-5555-4555-8555-555555555555";
const PROPERTY_ID = "66666666-6666-4666-8666-666666666666";
const WORKER_ID = "77777777-7777-4777-8777-777777777777";
const INVITATION_ID = "88888888-8888-4888-8888-888888888888";

function createConfig() {
  return { get: vi.fn(() => undefined) } as unknown as ConfigService;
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

describe("WorkspaceService.assertWorkspaceAccess", () => {
  it("denies technical_administrator operational workspace access without querying memberships", async () => {
    const prisma = {
      workspaceMembership: { findUnique: vi.fn() },
    } as unknown as PrismaService;
    const service = new WorkspaceService(
      prisma,
      createConfig(),
      createAuthServiceMock(),
    );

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
        createAuthServiceMock(),
      ).assertWorkspaceAccess(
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
        createAuthServiceMock(),
      ).assertWorkspaceAccess(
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
      createAuthServiceMock(),
    );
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

describe("WorkspaceService invitations & grants", () => {
  it("rejects creating invitations targeting archived or foreign properties/workers", async () => {
    const prisma = {
      property: { findMany: vi.fn().mockResolvedValue([]) },
      worker: { findMany: vi.fn().mockResolvedValue([]) },
    } as unknown as PrismaService;

    const service = new WorkspaceService(
      prisma,
      createConfig(),
      createAuthServiceMock(),
    );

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
      createAuthServiceMock(createAuth(MANAGER_USER_ID, "other@olivetrack.es")),
    );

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
      createAuthServiceMock(createAuth(MANAGER_USER_ID, "intended@olivetrack.es")),
    );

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
      createAuthServiceMock(createAuth(MANAGER_USER_ID, "intended@olivetrack.es")),
    );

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
        createAuthServiceMock(),
      ).replacePropertyGrants(WORKSPACE_ID, MEMBERSHIP_ID, PROPERTY_ID, {
        operationCodes: ["property.consult"],
      }),
    ).rejects.toThrow(BadRequestException);

    const ownerPrisma = {
      workspaceMembership: {
        findUnique: vi.fn().mockResolvedValue({
          id: MEMBERSHIP_ID,
          workspaceRole: "owner",
          accessStatus: "active",
        }),
      },
    } as unknown as PrismaService;

    await expect(
      new WorkspaceService(
        ownerPrisma,
        createConfig(),
        createAuthServiceMock(),
      ).revokeMembership(WORKSPACE_ID, MEMBERSHIP_ID),
    ).rejects.toThrow(ForbiddenException);
  });
});