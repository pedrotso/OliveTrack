import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
  Inject,
} from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { Prisma } from "@prisma/client";
import type { z } from "zod";
import { PrismaService } from "../../prisma/prisma.service";
import {
  generateOpaqueToken,
  hashPassword,
  hashToken,
  verifyPassword,
} from "./auth.crypto";
import type {
  activateOwnerSchema,
  loginSchema,
  passwordResetConfirmSchema,
  passwordResetRequestSchema,
  provisionOwnerSchema,
  resendActivationSchema,
  updatePasswordSchema,
} from "./auth.schemas";
import {
  formatSessionValidation,
  type ActiveMembershipSummary,
  type AuthenticatedSessionContext,
  type AuthenticatedUserSummary,
  type AuthSessionResponse,
} from "./auth.types";

type ProvisionOwnerInput = z.infer<typeof provisionOwnerSchema>;
type ActivateOwnerInput = z.infer<typeof activateOwnerSchema>;
type ResendActivationInput = z.infer<typeof resendActivationSchema>;
type LoginInput = z.infer<typeof loginSchema>;
type PasswordResetRequestInput = z.infer<typeof passwordResetRequestSchema>;
type PasswordResetConfirmInput = z.infer<typeof passwordResetConfirmSchema>;
type UpdatePasswordInput = z.infer<typeof updatePasswordSchema>;

const HOUR_MS = 60 * 60 * 1000;
const MINUTE_MS = 60 * 1000;
const GENERIC_RESET_MESSAGE =
  "If an active account matches that email, password reset instructions have been issued.";

@Injectable()
export class AuthService {
  constructor(
  @Inject(PrismaService) private readonly prisma: PrismaService,
  @Inject(ConfigService) private readonly config: ConfigService,
  ) {}

  private parsePositiveNumber(raw: string | undefined, fallback: number): number {
    const parsed = Number(raw);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
  }

  private getSessionTtlMs(): number {
    return (
      this.parsePositiveNumber(this.config.get<string>("SESSION_TTL_HOURS"), 720) *
      HOUR_MS
    );
  }

  private getOfflineValidationTtlMs(): number {
    return (
      this.parsePositiveNumber(
        this.config.get<string>("OFFLINE_VALIDATION_TTL_HOURS"),
        168,
      ) * HOUR_MS
    );
  }

  private getActivationTokenTtlMs(): number {
    return (
      this.parsePositiveNumber(
        this.config.get<string>("ACTIVATION_TOKEN_TTL_HOURS"),
        72,
      ) * HOUR_MS
    );
  }

  private getPasswordResetTokenTtlMs(): number {
    return (
      this.parsePositiveNumber(
        this.config.get<string>("PASSWORD_RESET_TOKEN_TTL_MINUTES"),
        60,
      ) * MINUTE_MS
    );
  }

  private shouldExposeDevTokens(): boolean {
    const flag = this.config.get<string>("AUTH_DEV_EXPOSE_TOKENS");
    return (
      this.config.get<string>("NODE_ENV") !== "production" &&
      flag?.trim().toLowerCase() === "true"
    );
  }

  private toUserSummary(user: {
    id: string;
    name: string;
    normalisedEmail: string;
    emailVerifiedAt: Date | null;
    accountStatus: AuthenticatedUserSummary["accountStatus"];
    systemRole: AuthenticatedUserSummary["systemRole"];
  }): AuthenticatedUserSummary {
    return {
      id: user.id,
      name: user.name,
      normalisedEmail: user.normalisedEmail,
      emailVerifiedAt: user.emailVerifiedAt,
      accountStatus: user.accountStatus,
      systemRole: user.systemRole,
    };
  }

  async loadActiveMemberships(userId: string): Promise<ActiveMembershipSummary[]> {
    const rows = await this.prisma.workspaceMembership.findMany({
      where: {
        userId,
        accessStatus: "active",
        workspace: { status: "active" },
      },
      include: {
        workspace: true,
        accessGrants: {
          select: { propertyId: true, operationCode: true },
        },
        workerAvailability: {
          select: { workerId: true },
        },
      },
      orderBy: { createdAt: "asc" },
    });

    return rows.map((row) => {
      const grouped = new Map<string, string[]>();
      for (const grant of row.accessGrants) {
        const list = grouped.get(grant.propertyId) ?? [];
        list.push(grant.operationCode);
        grouped.set(grant.propertyId, list);
      }

      return {
        id: row.id,
        workspaceId: row.workspaceId,
        workspaceName: row.workspace.name,
        businessTimezone: row.workspace.businessTimezone,
        workspaceRole: row.workspaceRole,
        propertyGrants: [...grouped.entries()].map(([propertyId, operationCodes]) => ({
          propertyId,
          operationCodes: operationCodes.sort(),
        })),
        availableWorkerIds: row.workerAvailability.map((w) => w.workerId),
      };
    });
  }

  async authenticateBearerToken(
    rawToken: string,
  ): Promise<AuthenticatedSessionContext> {
    const tokenHash = hashToken(rawToken);
    const now = new Date();

    const session = await this.prisma.authSession.findUnique({
      where: { tokenHash },
      include: { user: true },
    });

    if (
      !session ||
      session.revokedAt !== null ||
      session.expiresAt <= now ||
      session.user.accountStatus !== "active" ||
      session.user.emailVerifiedAt === null
    ) {
      throw new UnauthorizedException("Invalid or expired session.");
    }

    return {
      session: {
        id: session.id,
        deviceLabel: session.deviceLabel,
        lastValidatedAt: session.lastValidatedAt,
        offlineExpiresAt: session.offlineExpiresAt,
        expiresAt: session.expiresAt,
      },
      user: this.toUserSummary(session.user),
    };
  }

  async provisionOwner(adminUserId: string, input: ProvisionOwnerInput) {
    const now = new Date();
    const rawToken = generateOpaqueToken();
    const tokenHash = hashToken(rawToken);
    const expiresAt = new Date(now.getTime() + this.getActivationTokenTtlMs());

    try {
      const created = await this.prisma.$transaction(async (tx) => {
        const owner = await tx.user.create({
          data: {
            name: input.ownerName,
            normalisedEmail: input.ownerEmail,
            provisionedByAdminId: adminUserId,
            accountStatus: "pending",
            systemRole: "standard",
          },
        });

        const workspace = await tx.workspace.create({
          data: {
            name: input.workspaceName,
            businessTimezone: input.businessTimezone,
            status: "pending",
          },
        });

        const membership = await tx.workspaceMembership.create({
          data: {
            workspaceId: workspace.id,
            userId: owner.id,
            workspaceRole: "owner",
            accessStatus: "pending",
          },
        });

        await tx.authChallenge.create({
          data: {
            userId: owner.id,
            purpose: "email_verification",
            tokenHash,
            expiresAt,
          },
        });

        return { owner, workspace, membership };
      });

      return {
        owner: this.toUserSummary(created.owner),
        workspace: {
          id: created.workspace.id,
          name: created.workspace.name,
          businessTimezone: created.workspace.businessTimezone,
          status: created.workspace.status,
        },
        membershipId: created.membership.id,
        activationExpiresAt: expiresAt.toISOString(),
        ...(this.shouldExposeDevTokens() ? { devToken: rawToken } : {}),
      };
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === "P2002"
      ) {
        throw new ConflictException("An account with this email already exists.");
      }
      throw error;
    }
  }

  async resendOwnerActivation(input: ResendActivationInput) {
    const owner = await this.prisma.user.findUnique({
      where: { normalisedEmail: input.ownerEmail },
      include: {
        workspaceMemberships: {
          where: { workspaceRole: "owner", accessStatus: "pending" },
        },
      },
    });

    if (!owner) {
      throw new NotFoundException("Provisioned owner account not found.");
    }

    if (
      owner.accountStatus !== "pending" ||
      owner.emailVerifiedAt !== null ||
      owner.workspaceMemberships.length === 0
    ) {
      throw new ConflictException("This account does not have a pending owner activation.");
    }

    const now = new Date();
    const rawToken = generateOpaqueToken();
    const tokenHash = hashToken(rawToken);
    const expiresAt = new Date(now.getTime() + this.getActivationTokenTtlMs());

    await this.prisma.$transaction(async (tx) => {
      await tx.authChallenge.updateMany({
        where: {
          userId: owner.id,
          purpose: "email_verification",
          consumedAt: null,
        },
        data: { consumedAt: now },
      });

      await tx.authChallenge.create({
        data: {
          userId: owner.id,
          purpose: "email_verification",
          tokenHash,
          expiresAt,
        },
      });
    });

    return {
      message: "Activation challenge reissued.",
      activationExpiresAt: expiresAt.toISOString(),
      ...(this.shouldExposeDevTokens() ? { devToken: rawToken } : {}),
    };
  }

  async activateOwner(input: ActivateOwnerInput): Promise<AuthSessionResponse> {
    const now = new Date();
    const challengeHash = hashToken(input.token);

    const challenge = await this.prisma.authChallenge.findUnique({
      where: { tokenHash: challengeHash },
      include: {
        user: {
          include: {
            workspaceMemberships: {
              where: { workspaceRole: "owner" },
            },
          },
        },
      },
    });

    if (
      !challenge ||
      challenge.purpose !== "email_verification" ||
      challenge.consumedAt !== null ||
      challenge.expiresAt <= now
    ) {
      throw new UnauthorizedException("Invalid or expired activation token.");
    }

    if (challenge.user.accountStatus === "disabled") {
      throw new ForbiddenException("This account is disabled.");
    }

    if (challenge.user.accountStatus === "active") {
      throw new ConflictException("This account is already active.");
    }

    const ownerMembership = challenge.user.workspaceMemberships[0];
    if (!ownerMembership) {
      throw new ConflictException("No owner workspace is provisioned for this account.");
    }

    const passwordHash = await hashPassword(input.password);
    const rawSessionToken = generateOpaqueToken();
    const sessionTokenHash = hashToken(rawSessionToken);
    const expiresAt = new Date(now.getTime() + this.getSessionTtlMs());
    const offlineExpiresAt = new Date(now.getTime() + this.getOfflineValidationTtlMs());

    const { updatedUser, session } = await this.prisma.$transaction(async (tx) => {
      const consumed = await tx.authChallenge.updateMany({
        where: {
          id: challenge.id,
          consumedAt: null,
          expiresAt: { gt: now },
        },
        data: { consumedAt: now },
      });

      if (consumed.count !== 1) {
        throw new ConflictException("Activation token has already been used or expired.");
      }

      await tx.authChallenge.updateMany({
        where: {
          userId: challenge.userId,
          purpose: "email_verification",
          consumedAt: null,
        },
        data: { consumedAt: now },
      });

      await tx.userCredential.upsert({
        where: { userId: challenge.userId },
        create: {
          userId: challenge.userId,
          passwordHash,
          passwordUpdatedAt: now,
        },
        update: {
          passwordHash,
          passwordUpdatedAt: now,
        },
      });

      const user = await tx.user.update({
        where: { id: challenge.userId },
        data: {
          name: input.name ?? challenge.user.name,
          accountStatus: "active",
          emailVerifiedAt: now,
          revision: { increment: 1 },
        },
      });

      await tx.workspace.update({
        where: { id: ownerMembership.workspaceId },
        data: {
          status: "active",
          revision: { increment: 1 },
        },
      });

      await tx.workspaceMembership.update({
        where: { id: ownerMembership.id },
        data: {
          accessStatus: "active",
          revokedAt: null,
          revision: { increment: 1 },
        },
      });

      const createdSession = await tx.authSession.create({
        data: {
          userId: user.id,
          tokenHash: sessionTokenHash,
          deviceLabel: input.deviceLabel ?? null,
          lastValidatedAt: now,
          offlineExpiresAt,
          expiresAt,
        },
      });

      return { updatedUser: user, session: createdSession };
    });

    const memberships = await this.loadActiveMemberships(updatedUser.id);

    return {
      sessionToken: rawSessionToken,
      expiresAt: session.expiresAt.toISOString(),
      sessionValidation: formatSessionValidation(
        now,
        session.lastValidatedAt,
        session.offlineExpiresAt,
      ),
      user: this.toUserSummary(updatedUser),
      memberships,
    };
  }

  async login(input: LoginInput): Promise<AuthSessionResponse> {
    const user = await this.prisma.user.findUnique({
      where: { normalisedEmail: input.email },
      include: { credential: true },
    });

    if (!user || !user.credential) {
      throw new UnauthorizedException("Invalid email or password.");
    }

    const passwordMatches = await verifyPassword(
      input.password,
      user.credential.passwordHash,
    );
    if (!passwordMatches) {
      throw new UnauthorizedException("Invalid email or password.");
    }

    if (user.accountStatus === "pending") {
      throw new ForbiddenException("Account activation is required before signing in.");
    }

    if (user.accountStatus === "disabled") {
      throw new ForbiddenException("This account is disabled.");
    }

    if (user.emailVerifiedAt === null) {
      throw new ForbiddenException("Email verification is required before signing in.");
    }

    const now = new Date();
    const rawSessionToken = generateOpaqueToken();
    const sessionTokenHash = hashToken(rawSessionToken);
    const expiresAt = new Date(now.getTime() + this.getSessionTtlMs());
    const offlineExpiresAt = new Date(now.getTime() + this.getOfflineValidationTtlMs());

    const session = await this.prisma.authSession.create({
      data: {
        userId: user.id,
        tokenHash: sessionTokenHash,
        deviceLabel: input.deviceLabel ?? null,
        lastValidatedAt: now,
        offlineExpiresAt,
        expiresAt,
      },
    });

    const memberships = await this.loadActiveMemberships(user.id);

    return {
      sessionToken: rawSessionToken,
      expiresAt: session.expiresAt.toISOString(),
      sessionValidation: formatSessionValidation(
        now,
        session.lastValidatedAt,
        session.offlineExpiresAt,
      ),
      user: this.toUserSummary(user),
      memberships,
    };
  }

  async logout(sessionId: string): Promise<{ message: string }> {
    await this.prisma.authSession.updateMany({
      where: { id: sessionId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    return { message: "Signed out." };
  }

  /**
   * Read-only session inspection: deliberately does NOT extend offlineExpiresAt (BR-002).
   */
  async getCurrentContext(auth: AuthenticatedSessionContext) {
    const now = new Date();
    const memberships = await this.loadActiveMemberships(auth.user.id);

    return {
      user: auth.user,
      memberships,
      sessionValidation: formatSessionValidation(
        now,
        auth.session.lastValidatedAt,
        auth.session.offlineExpiresAt,
      ),
    };
  }

  /**
   * Online revalidation endpoint (BR-002): always uses server time and flags simple clock rollback.
   */
  async revalidateSession(
    auth: AuthenticatedSessionContext,
    clientTimeRaw?: string,
  ) {
    let clockRollbackDetected = false;
    if (clientTimeRaw !== undefined) {
      const clientDate = new Date(clientTimeRaw);
      if (Number.isNaN(clientDate.getTime())) {
        throw new BadRequestException("clientTime must be a valid ISO-8601 timestamp.");
      }
      if (clientDate.getTime() < auth.session.lastValidatedAt.getTime()) {
        clockRollbackDetected = true;
      }
    }

    const now = new Date();
    const offlineExpiresAt = new Date(now.getTime() + this.getOfflineValidationTtlMs());

    const updated = await this.prisma.authSession.updateMany({
      where: {
        id: auth.session.id,
        revokedAt: null,
        expiresAt: { gt: now },
      },
      data: {
        lastValidatedAt: now,
        offlineExpiresAt,
      },
    });

    if (updated.count !== 1) {
      throw new UnauthorizedException("Session is no longer active.");
    }

    return {
      sessionValidation: formatSessionValidation(now, now, offlineExpiresAt),
      clockRollbackDetected,
    };
  }

  async requestPasswordReset(input: PasswordResetRequestInput) {
    const user = await this.prisma.user.findUnique({
      where: { normalisedEmail: input.email },
    });

    if (!user || user.accountStatus !== "active" || user.emailVerifiedAt === null) {
      return { message: GENERIC_RESET_MESSAGE };
    }

    const now = new Date();
    const rawToken = generateOpaqueToken();
    const tokenHash = hashToken(rawToken);
    const expiresAt = new Date(now.getTime() + this.getPasswordResetTokenTtlMs());

    await this.prisma.$transaction(async (tx) => {
      await tx.authChallenge.updateMany({
        where: {
          userId: user.id,
          purpose: "password_reset",
          consumedAt: null,
        },
        data: { consumedAt: now },
      });

      await tx.authChallenge.create({
        data: {
          userId: user.id,
          purpose: "password_reset",
          tokenHash,
          expiresAt,
        },
      });
    });

    return {
      message: GENERIC_RESET_MESSAGE,
      ...(this.shouldExposeDevTokens() ? { devToken: rawToken } : {}),
    };
  }

  async confirmPasswordReset(input: PasswordResetConfirmInput) {
    const now = new Date();
    const tokenHash = hashToken(input.token);

    const challenge = await this.prisma.authChallenge.findUnique({
      where: { tokenHash },
      include: { user: true },
    });

    if (
      !challenge ||
      challenge.purpose !== "password_reset" ||
      challenge.consumedAt !== null ||
      challenge.expiresAt <= now ||
      challenge.user.accountStatus !== "active"
    ) {
      throw new UnauthorizedException("Invalid or expired password reset token.");
    }

    const passwordHash = await hashPassword(input.newPassword);

    await this.prisma.$transaction(async (tx) => {
      const consumed = await tx.authChallenge.updateMany({
        where: {
          id: challenge.id,
          consumedAt: null,
          expiresAt: { gt: now },
        },
        data: { consumedAt: now },
      });

      if (consumed.count !== 1) {
        throw new ConflictException("Password reset token has already been used or expired.");
      }

      await tx.authChallenge.updateMany({
        where: {
          userId: challenge.userId,
          purpose: "password_reset",
          consumedAt: null,
        },
        data: { consumedAt: now },
      });

      await tx.userCredential.upsert({
        where: { userId: challenge.userId },
        create: {
          userId: challenge.userId,
          passwordHash,
          passwordUpdatedAt: now,
        },
        update: {
          passwordHash,
          passwordUpdatedAt: now,
        },
      });

      await tx.authSession.updateMany({
        where: { userId: challenge.userId, revokedAt: null },
        data: { revokedAt: now },
      });
    });

    return { message: "Password updated. Please sign in again." };
  }

  async updatePassword(
    auth: AuthenticatedSessionContext,
    input: UpdatePasswordInput,
  ) {
    const credential = await this.prisma.userCredential.findUnique({
      where: { userId: auth.user.id },
    });

    if (!credential) {
      throw new UnauthorizedException("No password credential found for this account.");
    }

    const matches = await verifyPassword(input.currentPassword, credential.passwordHash);
    if (!matches) {
      throw new UnauthorizedException("Current password is incorrect.");
    }

    const now = new Date();
    const passwordHash = await hashPassword(input.newPassword);

    await this.prisma.$transaction(async (tx) => {
      await tx.userCredential.update({
        where: { userId: auth.user.id },
        data: { passwordHash, passwordUpdatedAt: now },
      });

      // Revoke all other active sessions while keeping the current session alive.
      await tx.authSession.updateMany({
        where: {
          userId: auth.user.id,
          id: { not: auth.session.id },
          revokedAt: null,
        },
        data: { revokedAt: now },
      });
    });

    return { message: "Password updated and other active sessions revoked." };
  }
}