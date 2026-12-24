import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  HttpException,
  HttpStatus,
  UnauthorizedException,
} from "@nestjs/common";
import type { ConfigService } from "@nestjs/config";
import { Prisma } from "@prisma/client";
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
const WORKSPACE_ID = "66666666-6666-4666-8666-666666666666";
const MEMBERSHIP_ID = "55555555-5555-4555-8555-555555555555";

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

const mail = {
  sendVerification: vi.fn(),
  sendPasswordReset: vi.fn(),
  sendInvitation: vi.fn(),
  sendAccountExists: vi.fn(),
} as never;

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
  it("registers a pending owner and single pending workspace", async () => {
    const tx = {
      user: {
        create: vi.fn().mockResolvedValue({
          id: USER_ID,
          name: "Ana Owner",
          normalisedEmail: "ana@olivetrack.es",
          emailVerifiedAt: null,
          accountStatus: "pending",
          systemRole: "standard",
        }),
      },
      userCredential: { create: vi.fn().mockResolvedValue({}) },
      workspace: {
        create: vi.fn().mockResolvedValue({
          id: WORKSPACE_ID,
          name: "Finca Ana",
          businessTimezone: "Europe/Madrid",
          status: "pending",
        }),
      },
      workspaceMembership: {
        create: vi.fn().mockResolvedValue({ id: MEMBERSHIP_ID }),
      },
      authChallenge: { create: vi.fn().mockResolvedValue({}) },
    };
    const prisma = {
      user: { findUnique: vi.fn().mockResolvedValue(null) },
      $transaction: vi.fn(async (fn: (t: typeof tx) => Promise<unknown>) => fn(tx)),
    } as unknown as PrismaService;

    const service = new AuthService(
      prisma,
      createConfig({ NODE_ENV: "development", AUTH_DEV_EXPOSE_TOKENS: "true" }), mail);
    const res = await service.registerOwner({
      name: "Ana Owner",
      email: "ana@olivetrack.es",
      password: "strong-password-1",
      workspaceName: "Finca Ana",
      businessTimezone: "Europe/Madrid",
    });

    expect("owner" in res).toBe(false);
    expect(tx.user.create).toHaveBeenCalledTimes(1);
    expect(tx.workspace.create).toHaveBeenCalledTimes(1);
    expect("devToken" in res).toBe(true);
  });

  it("answers an existing email like a new one and changes nothing (UC-01 A2)", async () => {
    const prisma = {
      user: {
        findUnique: vi.fn().mockResolvedValue({
          id: USER_ID,
          accountStatus: "active",
          workspaceMemberships: [],
        }),
      },
      $transaction: vi.fn(),
    } as unknown as PrismaService;

    const res = await new AuthService(
      prisma,
      createConfig({ AUTH_DEV_EXPOSE_TOKENS: "true" }),
      mail,
    ).registerOwner({
      name: "Ana Owner",
      email: "ana@olivetrack.es",
      password: "strong-password-1",
      workspaceName: "Finca Ana",
      businessTimezone: "Europe/Madrid",
    });

    expect(Object.keys(res).sort()).toEqual(["message", "verificationExpiresAt"]);
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it("does not leak account existence or emit devToken on resendVerification for unknown/active accounts", async () => {
    for (const userRow of [
      null,
      {
        id: USER_ID,
        accountStatus: "active",
        emailVerifiedAt: new Date(),
        workspaceMemberships: [],
      },
    ]) {
      const prisma = {
        user: { findUnique: vi.fn().mockResolvedValue(userRow) },
        $transaction: vi.fn(),
      } as unknown as PrismaService;
      const service = new AuthService(
        prisma,
        createConfig({ AUTH_DEV_EXPOSE_TOKENS: "true" }), mail);
      const res = await service.resendVerification({ email: "ana@olivetrack.es" });
      expect("devToken" in res).toBe(false);
      expect(prisma.$transaction).not.toHaveBeenCalled();
    }
  });

  it("rejects invalid, disabled, or already-active email verification attempts", async () => {
    const validChallenge = {
      id: "44444444-4444-4444-8444-444444444444",
      userId: USER_ID,
      purpose: "email_verification",
      consumedAt: null,
      expiresAt: new Date(Date.now() + 60_000),
      user: {
        accountStatus: "pending",
        credential: { passwordHash: "scrypt$..." },
        workspaceMemberships: [{ id: MEMBERSHIP_ID, workspaceId: WORKSPACE_ID }],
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
      new AuthService(expiredPrisma, createConfig(), mail).verifyEmail({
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
      new AuthService(disabledPrisma, createConfig(), mail).verifyEmail({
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
      new AuthService(activePrisma, createConfig(), mail).verifyEmail({
        token: "0123456789abcdef0123456789abcdef",
        password: "strong-password-1",
      }),
    ).rejects.toThrow(ConflictException);
  });

  it("activates existing user and workspace without changing User.id on verifyEmail", async () => {
    const tx = {
      authChallenge: {
        updateMany: vi.fn().mockResolvedValue({ count: 1 }),
      },
      user: {
        update: vi.fn().mockResolvedValue({
          id: USER_ID,
          name: "Ana Owner",
          normalisedEmail: "ana@olivetrack.es",
          emailVerifiedAt: new Date(),
          accountStatus: "active",
          systemRole: "standard",
        }),
      },
      workspace: {
        create: vi.fn(),
        update: vi.fn().mockResolvedValue({ id: WORKSPACE_ID, status: "active" }),
      },
      workspaceMembership: {
        update: vi.fn().mockResolvedValue({ id: MEMBERSHIP_ID, accessStatus: "active" }),
      },
      authSession: {
        create: vi.fn().mockResolvedValue({
          id: SESSION_ID,
          lastValidatedAt: new Date(),
          offlineExpiresAt: new Date(Date.now() + 86_400_000),
          expiresAt: new Date(Date.now() + 86_400_000 * 30),
        }),
      },
    };
    const prisma = {
      authChallenge: {
        findUnique: vi.fn().mockResolvedValue({
          id: "44444444-4444-4444-8444-444444444444",
          userId: USER_ID,
          purpose: "email_verification",
          consumedAt: null,
          expiresAt: new Date(Date.now() + 60_000),
          user: {
            accountStatus: "pending",
            credential: { passwordHash: await hashPassword("strong-password-1") },
            workspaceMemberships: [{ id: MEMBERSHIP_ID, workspaceId: WORKSPACE_ID }],
          },
        }),
      },
      workspaceMembership: { findMany: vi.fn().mockResolvedValue([]) },
      $transaction: vi.fn(async (fn: (t: typeof tx) => Promise<unknown>) => fn(tx)),
    } as unknown as PrismaService;

    const res = await new AuthService(prisma, createConfig(), mail).verifyEmail({
      token: "0123456789abcdef0123456789abcdef",
        password: "strong-password-1",
    });

    expect(res.user.id).toBe(USER_ID);
    expect(tx.workspace.create).not.toHaveBeenCalled();
    expect(tx.workspace.update).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: WORKSPACE_ID } }),
    );
  });

  it("does not activate an account when the password is wrong", async () => {
    const prisma = {
      authChallenge: {
        findUnique: vi.fn().mockResolvedValue({
          purpose: "email_verification",
          consumedAt: null,
          expiresAt: new Date(Date.now() + 60_000),
          user: {
            accountStatus: "pending",
            credential: { passwordHash: await hashPassword("attacker-password") },
            workspaceMemberships: [{ id: MEMBERSHIP_ID, workspaceId: WORKSPACE_ID }],
          },
        }),
      },
      $transaction: vi.fn(),
    } as unknown as PrismaService;

    await expect(
      new AuthService(prisma, createConfig(), mail).verifyEmail({
        token: "0123456789abcdef0123456789abcdef",
        password: "victim-password",
      }),
    ).rejects.toThrow(UnauthorizedException);
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it("never extends offlineExpiresAt on passive GET /auth/me reads (BR-002)", async () => {
    const prisma = {
      workspaceMembership: { findMany: vi.fn().mockResolvedValue([]) },
      authSession: { update: vi.fn(), updateMany: vi.fn() },
    } as unknown as PrismaService;

    const service = new AuthService(prisma, createConfig(), mail);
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

    const service = new AuthService(prisma, createConfig(), mail);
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

  it("caps offlineExpiresAt at session.expiresAt on revalidateSession and login", async () => {
    const soonExpiry = new Date(Date.now() + 2 * 60 * 60 * 1000);
    const revalPrisma = {
      authSession: { updateMany: vi.fn().mockResolvedValue({ count: 1 }) },
    } as unknown as PrismaService;
    const auth = createAuthContext({
      session: {
        id: SESSION_ID,
        deviceLabel: null,
        lastValidatedAt: new Date(Date.now() - 60_000),
        offlineExpiresAt: new Date(Date.now() + 60 * 60 * 1000),
        expiresAt: soonExpiry,
      },
    });

    const reval = await new AuthService(
      revalPrisma,
      createConfig({ OFFLINE_VALIDATION_TTL_HOURS: "168" }), mail).revalidateSession(auth);
    expect(reval.sessionValidation.offlineExpiresAt).toBe(soonExpiry.toISOString());

    const passwordHash = await hashPassword("right-password");
    const loginPrisma = {
      user: {
        findUnique: vi.fn().mockResolvedValue({
          id: USER_ID,
          name: "Ana Owner",
          normalisedEmail: "ana@olivetrack.es",
          emailVerifiedAt: new Date("2026-12-01T10:00:00.000Z"),
          accountStatus: "active",
          systemRole: "standard",
          credential: { passwordHash },
        }),
      },
      authSession: {
        create: vi.fn(
          async ({
            data,
          }: {
            data: { lastValidatedAt: Date; offlineExpiresAt: Date; expiresAt: Date };
          }) => ({
            id: SESSION_ID,
            ...data,
          }),
        ),
      },
      workspaceMembership: { findMany: vi.fn().mockResolvedValue([]) },
    } as unknown as PrismaService;

    const loginRes = await new AuthService(
      loginPrisma,
      createConfig({
        SESSION_TTL_HOURS: "12",
        OFFLINE_VALIDATION_TTL_HOURS: "168",
      }), mail).login({ email: "ana@olivetrack.es", password: "right-password" });
    expect(loginRes.sessionValidation.offlineExpiresAt).toBe(loginRes.expiresAt);
  });

  it("rate-limits repeated failed logins with 429, resets email on success, and expires after the window", async () => {
    const passwordHash = await hashPassword("right-password");
    const findUnique = vi.fn().mockResolvedValue({
      id: USER_ID,
      name: "Ana Owner",
      normalisedEmail: "ana@olivetrack.es",
      emailVerifiedAt: new Date("2026-12-01T10:00:00.000Z"),
      accountStatus: "active",
      systemRole: "standard",
      credential: { passwordHash },
    });
    const prisma = {
      user: { findUnique },
      authSession: {
        create: vi.fn(
          async ({
            data,
          }: {
            data: { lastValidatedAt: Date; offlineExpiresAt: Date; expiresAt: Date };
          }) => ({
            id: SESSION_ID,
            ...data,
          }),
        ),
      },
      workspaceMembership: { findMany: vi.fn().mockResolvedValue([]) },
    } as unknown as PrismaService;

    const baseTime = Date.now();
    const nowSpy = vi.spyOn(Date, "now").mockReturnValue(baseTime);
    try {
      const service = new AuthService(
        prisma,
        createConfig({
          LOGIN_RATE_LIMIT_MAX_ATTEMPTS: "5",
          LOGIN_RATE_LIMIT_IP_MAX_ATTEMPTS: "8",
          LOGIN_RATE_LIMIT_WINDOW_MINUTES: "15",
        }), mail);

      for (let i = 0; i < 5; i++) {
        await expect(
          service.login({ email: "ana@olivetrack.es", password: "wrong" }, "10.0.0.1"),
        ).rejects.toThrow(UnauthorizedException);
      }

      const callsBeforeLimit = findUnique.mock.calls.length;
      await expect(
        service.login(
          { email: "ana@olivetrack.es", password: "right-password" },
          "10.0.0.1",
        ),
      ).rejects.toSatisfy(
        (err: unknown) =>
          err instanceof HttpException &&
          err.getStatus() === HttpStatus.TOO_MANY_REQUESTS,
      );
      expect(findUnique.mock.calls.length).toBe(callsBeforeLimit);

      // Advance past the 15-minute window: login works again and resets email counter.
      nowSpy.mockReturnValue(baseTime + 15 * 60 * 1000 + 1);
      const ok = await service.login(
        { email: "ana@olivetrack.es", password: "right-password" },
        "10.0.0.1",
      );
      expect(ok.user.id).toBe(USER_ID);
    } finally {
      nowSpy.mockRestore();
    }
  });

  it("rate-limits login bursts per IP across distinct emails", async () => {
    const prisma = {
      user: { findUnique: vi.fn().mockResolvedValue(null) },
    } as unknown as PrismaService;
    const service = new AuthService(
      prisma,
      createConfig({
        LOGIN_RATE_LIMIT_MAX_ATTEMPTS: "5",
        LOGIN_RATE_LIMIT_IP_MAX_ATTEMPTS: "3",
        LOGIN_RATE_LIMIT_WINDOW_MINUTES: "15",
      }), mail);

    for (let i = 0; i < 3; i++) {
      await expect(
        service.login({ email: `u${i}@olivetrack.es`, password: "wrong" }, "10.0.0.2"),
      ).rejects.toThrow(UnauthorizedException);
    }

    await expect(
      service.login({ email: "u99@olivetrack.es", password: "wrong" }, "10.0.0.2"),
    ).rejects.toSatisfy(
      (err: unknown) =>
        err instanceof HttpException &&
        err.getStatus() === HttpStatus.TOO_MANY_REQUESTS,
    );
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
      const service = new AuthService(prisma, createConfig(), mail);
      await expect(service.authenticateBearerToken("raw-token")).rejects.toThrow(
        UnauthorizedException,
      );
    }

    const prisma = {
      authSession: { findUnique: vi.fn().mockResolvedValue(baseSession) },
    } as unknown as PrismaService;
    const service = new AuthService(prisma, createConfig(), mail);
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

      const service = new AuthService(prisma, createConfig(), mail);
      await expect(
        service.login({ email: "ana@olivetrack.es", password: "valid-secret-123" }),
      ).rejects.toThrow(ForbiddenException);
    }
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
      }), mail);

    const res = await service.requestPasswordReset({ email: "ana@olivetrack.es" });
    expect("devToken" in res).toBe(false);
  });
});