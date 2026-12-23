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
  hashPassword,
  hashToken,
  isValidIanaTimezone,
  normaliseEmail,
  verifyPassword,
} from "./auth.crypto";
import {
  DEFAULT_MANAGER_OPERATIONS,
  PAIRED_FINANCIAL_CONSULT_OPERATIONS,
  validatePropertyOperationSet,
} from "./auth.permissions";
import { initialGrantsSchema } from "./auth.schemas";
import { AuthService } from "./auth.service";
import type { AuthenticatedSessionContext } from "./auth.types";

const USER_ID = "11111111-1111-4111-8111-111111111111";
const SESSION_ID = "22222222-2222-4222-8222-222222222222";
const PROPERTY_ID = "33333333-3333-4333-8333-333333333333";

function createConfig(overrides: Record<string, string | undefined> = {}) {
  return {
    get: vi.fn((key: string) => overrides[key]),
  } as unknown as ConfigService;
}

function createAuthContext(
  overrides: Partial<AuthenticatedSessionContext> = {},
): AuthenticatedSessionContext {
  const lastValidatedAt = new Date("2026-12-23T10:00:00.000Z");
  const offlineExpiresAt = new Date("2026-12-30T10:00:00.000Z");
  const expiresAt = new Date("2027-01-22T10:00:00.000Z");

  return {
    session: {
      id: SESSION_ID,
      deviceLabel: "pixel-field",
      lastValidatedAt,
      offlineExpiresAt,
      expiresAt,
    },
    user: {
      id: USER_ID,
      name: "Ana Owner",
      normalisedEmail: "ana@olivetrack.es",
      emailVerifiedAt: new Date("2026-12-01T10:00:00.000Z"),
      accountStatus: "active",
      systemRole: "standard",
    },
    ...overrides,
  };
}

describe("auth.crypto", () => {
  it("hashes passwords with unique salts and verifies correctly", async () => {
    const hashA = await hashPassword("correct-horse-battery");
    const hashB = await hashPassword("correct-horse-battery");

    expect(hashA).toMatch(/^scrypt\$/);
    expect(hashA).not.toBe(hashB);
    expect(await verifyPassword("correct-horse-battery", hashA)).toBe(true);
    expect(await verifyPassword("wrong-password", hashA)).toBe(false);
    expect(await verifyPassword("anything", "not-a-valid-hash")).toBe(false);
  });

  it("normalises emails and validates IANA timezones", () => {
    expect(normaliseEmail("  Owner@OliveTrack.ES ")).toBe("owner@olivetrack.es");
    expect(isValidIanaTimezone("Europe/Madrid")).toBe(true);
    expect(isValidIanaTimezone("Mars/Olympus")).toBe(false);
    expect(isValidIanaTimezone("   ")).toBe(false);
  });
});

describe("auth.permissions & initialGrantsSchema", () => {
  it("accepts the default Field Manager permission set", () => {
    const result = validatePropertyOperationSet(DEFAULT_MANAGER_OPERATIONS);
    expect(result.ok).toBe(true);
  });

  it("blocks removing mandatory insurance consultation", () => {
    const withoutInsurance = DEFAULT_MANAGER_OPERATIONS.filter(
      (code) => code !== "document.insurance.consult",
    );
    const result = validatePropertyOperationSet(withoutInsurance);
    expect(result.ok).toBe(false);
  });

  it("requires financial consultation operations to be toggled together", () => {
    const partial = [
      ...DEFAULT_MANAGER_OPERATIONS,
      "indicator.financial.consult" as const,
    ];
    expect(validatePropertyOperationSet(partial).ok).toBe(false);

    const paired = [
      ...DEFAULT_MANAGER_OPERATIONS,
      ...PAIRED_FINANCIAL_CONSULT_OPERATIONS,
    ];
    expect(validatePropertyOperationSet(paired).ok).toBe(true);
  });

  it("keeps financial entry and correction as independent grants", () => {
    const entryOnly = [...DEFAULT_MANAGER_OPERATIONS, "financial.entry" as const];
    const correctOnly = [
      ...DEFAULT_MANAGER_OPERATIONS,
      "financial.correct" as const,
    ];
    expect(validatePropertyOperationSet(entryOnly).ok).toBe(true);
    expect(validatePropertyOperationSet(correctOnly).ok).toBe(true);
  });

  it("rejects duplicate propertyIds and unknown/owner-only codes", () => {
    const duplicate = initialGrantsSchema.safeParse({
      propertyGrants: [
        { propertyId: PROPERTY_ID },
        { propertyId: PROPERTY_ID },
      ],
    });
    expect(duplicate.success).toBe(false);

    const ownerOnly = initialGrantsSchema.safeParse({
      propertyGrants: [
        {
          propertyId: PROPERTY_ID,
          operationCodes: ["document.insurance.consult", "manager.invite"],
        },
      ],
    });
    expect(ownerOnly.success).toBe(false);
  });
});

describe("AuthService", () => {
  it("never extends offlineExpiresAt on passive GET /auth/me reads (BR-002)", async () => {
    const prisma = {
      workspaceMembership: { findMany: vi.fn().mockResolvedValue([]) },
      authSession: { update: vi.fn(), updateMany: vi.fn() },
    } as unknown as PrismaService;

    const service = new AuthService(prisma, createConfig());
    const auth = createAuthContext();
    const res = await service.getCurrentContext(auth);

    expect(res.sessionValidation.lastValidatedAt).toBe(
      auth.session.lastValidatedAt.toISOString(),
    );
    expect(res.sessionValidation.offlineExpiresAt).toBe(
      auth.session.offlineExpiresAt.toISOString(),
    );
    expect(prisma.authSession.update).not.toHaveBeenCalled();
    expect(prisma.authSession.updateMany).not.toHaveBeenCalled();
  });

  it("flags clock rollback during revalidation when clientTime precedes lastValidatedAt", async () => {
    const prisma = {
      authSession: { updateMany: vi.fn().mockResolvedValue({ count: 1 }) },
    } as unknown as PrismaService;

    const service = new AuthService(prisma, createConfig());
    const auth = createAuthContext();

    const rolledBack = await service.revalidateSession(
      auth,
      "2026-12-22T09:00:00.000Z",
    );
    expect(rolledBack.clockRollbackDetected).toBe(true);

    const normal = await service.revalidateSession(
      auth,
      "2026-12-23T12:00:00.000Z",
    );
    expect(normal.clockRollbackDetected).toBe(false);

    await expect(
      service.revalidateSession(auth, "not-a-timestamp"),
    ).rejects.toThrow(BadRequestException);
  });

  it("rejects revoked, expired, pending, or unverified sessions", async () => {
    const baseSession = {
      id: SESSION_ID,
      deviceLabel: null,
      lastValidatedAt: new Date("2026-12-23T10:00:00.000Z"),
      offlineExpiresAt: new Date("2026-12-30T10:00:00.000Z"),
      expiresAt: new Date(Date.now() + 60_000),
      revokedAt: null,
      user: {
        id: USER_ID,
        name: "Ana Owner",
        normalisedEmail: "ana@olivetrack.es",
        emailVerifiedAt: new Date("2026-12-01T10:00:00.000Z"),
        accountStatus: "active",
        systemRole: "standard",
      },
    };

    const cases = [
      null,
      { ...baseSession, revokedAt: new Date() },
      { ...baseSession, expiresAt: new Date(Date.now() - 1_000) },
      { ...baseSession, user: { ...baseSession.user, accountStatus: "pending" } },
      { ...baseSession, user: { ...baseSession.user, emailVerifiedAt: null } },
    ];

    for (const row of cases) {
      const prisma = {
        authSession: { findUnique: vi.fn().mockResolvedValue(row) },
      } as unknown as PrismaService;
      const service = new AuthService(prisma, createConfig());
      await expect(service.authenticateBearerToken("raw-token")).rejects.toThrow(
        UnauthorizedException,
      );
    }

    const prisma = {
      authSession: { findUnique: vi.fn().mockResolvedValue(baseSession) },
    } as unknown as PrismaService;
    const service = new AuthService(prisma, createConfig());
    const ok = await service.authenticateBearerToken("raw-token");
    expect(ok.user.id).toBe(USER_ID);
    expect(prisma.authSession.findUnique).toHaveBeenCalledWith({
      where: { tokenHash: hashToken("raw-token") },
      include: { user: true },
    });
  });

  it("blocks login for pending and disabled accounts even with valid password", async () => {
    const passwordHash = await hashPassword("valid-secret-123");

    for (const status of ["pending", "disabled"] as const) {
      const prisma = {
        user: {
          findUnique: vi.fn().mockResolvedValue({
            id: USER_ID,
            name: "Ana Owner",
            normalisedEmail: "ana@olivetrack.es",
            emailVerifiedAt: status === "pending" ? null : new Date(),
            accountStatus: status,
            systemRole: "standard",
            credential: { passwordHash },
          }),
        },
      } as unknown as PrismaService;

      const service = new AuthService(prisma, createConfig());
      await expect(
        service.login({ email: "ana@olivetrack.es", password: "valid-secret-123" }),
      ).rejects.toThrow(ForbiddenException);
    }
  });

  it("rejects invalid, disabled, or already-active owner activation attempts", async () => {
    const validChallenge = {
      id: "44444444-4444-4444-8444-444444444444",
      userId: USER_ID,
      purpose: "email_verification",
      consumedAt: null,
      expiresAt: new Date(Date.now() + 60_000),
      user: {
        accountStatus: "pending",
        workspaceMemberships: [],
      },
    };

    const expiredPrisma = {
      authChallenge: {
        findUnique: vi.fn().mockResolvedValue({
          ...validChallenge,
          expiresAt: new Date(Date.now() - 1_000),
        }),
      },
    } as unknown as PrismaService;
    await expect(
      new AuthService(expiredPrisma, createConfig()).activateOwner({
        token: "0123456789abcdef0123456789abcdef",
        password: "strong-password-1",
      }),
    ).rejects.toThrow(UnauthorizedException);

    const disabledPrisma = {
      authChallenge: {
        findUnique: vi.fn().mockResolvedValue({
          ...validChallenge,
          user: { ...validChallenge.user, accountStatus: "disabled" },
        }),
      },
    } as unknown as PrismaService;
    await expect(
      new AuthService(disabledPrisma, createConfig()).activateOwner({
        token: "0123456789abcdef0123456789abcdef",
        password: "strong-password-1",
      }),
    ).rejects.toThrow(ForbiddenException);

    const activePrisma = {
      authChallenge: {
        findUnique: vi.fn().mockResolvedValue({
          ...validChallenge,
          user: { ...validChallenge.user, accountStatus: "active" },
        }),
      },
    } as unknown as PrismaService;
    await expect(
      new AuthService(activePrisma, createConfig()).activateOwner({
        token: "0123456789abcdef0123456789abcdef",
        password: "strong-password-1",
      }),
    ).rejects.toThrow(ConflictException);
  });

  it("never exposes devToken when NODE_ENV is production", async () => {
    const prisma = {
      user: {
        findUnique: vi.fn().mockResolvedValue({
          id: USER_ID,
          accountStatus: "active",
          emailVerifiedAt: new Date(),
        }),
      },
      $transaction: vi.fn(async (fn: (tx: unknown) => Promise<unknown>) =>
        fn({
          authChallenge: {
            updateMany: vi.fn().mockResolvedValue({ count: 0 }),
            create: vi.fn().mockResolvedValue({}),
          },
        }),
      ),
    } as unknown as PrismaService;

    const service = new AuthService(
      prisma,
      createConfig({
        NODE_ENV: "production",
        AUTH_DEV_EXPOSE_TOKENS: "true",
      }),
    );

    const res = await service.requestPasswordReset({ email: "ana@olivetrack.es" });
    expect("devToken" in res).toBe(false);
  });
});