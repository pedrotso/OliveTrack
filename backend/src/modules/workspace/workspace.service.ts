import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { MailService } from "../../mail/mail.service";
import { PrismaService } from "../../prisma/prisma.service";
import {
  generateOpaqueToken,
  hashPassword,
  hashToken,
} from "../auth/auth.crypto";
import {
  validatePropertyOperationSet,
  type OperationCode,
} from "../auth/auth.permissions";
import {
  initialGrantsSchema,
  type acceptInvitationSchema,
  type createInvitationSchema,
  type updatePropertyGrantsSchema,
} from "../auth/auth.schemas";
import { AuthService } from "../auth/auth.service";
import {
  formatSessionValidation,
  type AuthenticatedSessionContext,
  type AuthSessionResponse,
} from "../auth/auth.types";
import type { WorkspaceAccessContext } from "./workspace.types";

type CreateInvitationInput = z.infer<typeof createInvitationSchema>;
type AcceptInvitationInput = z.infer<typeof acceptInvitationSchema>;
type UpdatePropertyGrantsInput = z.infer<typeof updatePropertyGrantsSchema>;
type InitialGrants = z.infer<typeof initialGrantsSchema>;

const HOUR_MS = 60 * 60 * 1000;
const uuidSchema = z.uuid();

@Injectable()
export class WorkspaceService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(ConfigService) private readonly config: ConfigService,
    @Inject(AuthService) private readonly authService: AuthService,
    @Inject(MailService) private readonly mail: MailService,
  ) {}

  private parsePositiveNumber(raw: string | undefined, fallback: number): number {
    const parsed = Number(raw);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
  }

  private getInvitationTokenTtlMs(): number {
    return (
      this.parsePositiveNumber(
        this.config.get<string>("INVITATION_TOKEN_TTL_HOURS"),
        168,
      ) * HOUR_MS
    );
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
        360,
      ) * HOUR_MS
    );
  }

  private computeOfflineExpiresAt(now: Date, sessionExpiresAt: Date): Date {
    return new Date(
      Math.min(
        now.getTime() + this.getOfflineValidationTtlMs(),
        sessionExpiresAt.getTime(),
      ),
    );
  }

  private shouldExposeDevTokens(): boolean {
    const flag = this.config.get<string>("AUTH_DEV_EXPOSE_TOKENS");
    return (
      this.config.get<string>("NODE_ENV") !== "production" &&
      flag?.trim().toLowerCase() === "true"
    );
  }

  parseUuidParam(name: string, value: string): string {
    const result = uuidSchema.safeParse(value);
    if (!result.success) {
      throw new BadRequestException(`Parameter '${name}' must be a valid UUID.`);
    }
    return result.data;
  }

  private normaliseInitialGrants(grants: InitialGrants) {
    const propertyGrants = grants.propertyGrants.map((entry) => {
      const check = validatePropertyOperationSet(entry.operationCodes);
      if (!check.ok) {
        throw new BadRequestException(check.reason);
      }
      return {
        propertyId: entry.propertyId,
        operationCodes: check.normalised,
      };
    });

    return {
      propertyGrants,
      workerIds: [...new Set(grants.workerIds)],
    };
  }

  private async assertTargetsValid(
    workspaceId: string,
    grants: { propertyGrants: { propertyId: string }[]; workerIds: string[] },
    isAcceptance: boolean,
  ): Promise<void> {
    const propertyIds = grants.propertyGrants.map((g) => g.propertyId);
    const properties = await this.prisma.property.findMany({
      where: {
        workspaceId,
        id: { in: propertyIds },
        archivedAt: null,
      },
      select: { id: true },
    });

    if (properties.length !== propertyIds.length) {
      const found = new Set(properties.map((p) => p.id));
      const invalid = propertyIds.filter((id) => !found.has(id));
      const message = `Properties are invalid, archived, or outside this workspace: ${invalid.join(", ")}.`;
      throw isAcceptance
        ? new ConflictException(message)
        : new BadRequestException(message);
    }

    if (grants.workerIds.length > 0) {
      const workers = await this.prisma.worker.findMany({
        where: {
          workspaceId,
          id: { in: grants.workerIds },
          archivedAt: null,
        },
        select: { id: true },
      });

      if (workers.length !== grants.workerIds.length) {
        const found = new Set(workers.map((w) => w.id));
        const invalid = grants.workerIds.filter((id) => !found.has(id));
        const message = `Workers are invalid, archived, or outside this workspace: ${invalid.join(", ")}.`;
        throw isAcceptance
          ? new ConflictException(message)
          : new BadRequestException(message);
      }
    }
  }

  /**
   * Reusable authorization check for AccessPolicyGuard and domain services.
   * Technical administrators are explicitly denied operational workspace access.
   */
  async assertWorkspaceAccess(
    auth: AuthenticatedSessionContext,
    workspaceId: string,
    options: {
      ownerOnly?: boolean;
      operationCode?: OperationCode;
      propertyId?: string;
    } = {},
  ): Promise<WorkspaceAccessContext> {
    if (auth.user.systemRole === "technical_administrator") {
      throw new ForbiddenException(
        "Technical administrator accounts cannot access operational workspaces.",
      );
    }

    const membership = await this.prisma.workspaceMembership.findUnique({
      where: { workspaceId_userId: { workspaceId, userId: auth.user.id } },
      include: { workspace: { select: { status: true } } },
    });

    if (
      !membership ||
      membership.accessStatus !== "active" ||
      membership.revokedAt !== null ||
      membership.workspace.status !== "active"
    ) {
      throw new ForbiddenException("Active workspace membership is required.");
    }

    if (options.ownerOnly && membership.workspaceRole !== "owner") {
      throw new ForbiddenException("Only the workspace owner can perform this action.");
    }

    if (membership.workspaceRole === "owner") {
      return {
        workspaceId,
        membershipId: membership.id,
        workspaceRole: membership.workspaceRole,
        ...(options.propertyId ? { propertyId: options.propertyId } : {}),
      };
    }

    if (options.operationCode) {
      if (!options.propertyId) {
        throw new ForbiddenException(
          "A property scope is required to verify manager operation permissions.",
        );
      }

      const grant = await this.prisma.accessGrant.findUnique({
        where: {
          membershipId_operationCode_propertyId: {
            membershipId: membership.id,
            operationCode: options.operationCode,
            propertyId: options.propertyId,
          },
        },
        select: { id: true },
      });

      if (!grant) {
        throw new ForbiddenException(
          `Missing '${options.operationCode}' permission for this property.`,
        );
      }
    }

    return {
      workspaceId,
      membershipId: membership.id,
      workspaceRole: membership.workspaceRole,
      ...(options.propertyId ? { propertyId: options.propertyId } : {}),
    };
  }

  /** Helper for multi-property campaign/indicator views to scope manager queries. */
  async resolveAuthorisedPropertyIds(
    auth: AuthenticatedSessionContext,
    workspaceId: string,
    operationCode: OperationCode,
  ): Promise<{ allProperties: boolean; propertyIds: string[] }> {
    const access = await this.assertWorkspaceAccess(auth, workspaceId);
    if (access.workspaceRole === "owner") {
      return { allProperties: true, propertyIds: [] };
    }

    const grants = await this.prisma.accessGrant.findMany({
      where: {
        workspaceId,
        membershipId: access.membershipId,
        operationCode,
      },
      select: { propertyId: true },
    });

    return {
      allProperties: false,
      propertyIds: grants.map((g) => g.propertyId),
    };
  }

  private async getManagerMembershipInWorkspace(
    workspaceId: string,
    membershipId: string,
  ) {
    const membership = await this.prisma.workspaceMembership.findUnique({
      where: { workspaceId_id: { workspaceId, id: membershipId } },
    });

    if (!membership) {
      throw new NotFoundException("Workspace membership not found.");
    }

    if (membership.workspaceRole === "owner") {
      throw new ForbiddenException(
        "Owner membership cannot be modified or revoked through manager delegation routes.",
      );
    }

    return membership;
  }

  async createInvitation(
    workspaceId: string,
    invitedByUserId: string,
    input: CreateInvitationInput,
  ) {
    const normalisedGrants = this.normaliseInitialGrants(input.initialGrants);
    await this.assertTargetsValid(workspaceId, normalisedGrants, false);

    const existingUser = await this.prisma.user.findUnique({
      where: { normalisedEmail: input.recipientEmail },
      include: {
        workspaceMemberships: {
          where: { workspaceId },
          select: { workspaceRole: true, accessStatus: true },
        },
      },
    });

    if (existingUser?.systemRole === "technical_administrator") {
      throw new BadRequestException(
        "Technical administrator accounts cannot be invited as managers.",
      );
    }

    const existingMembership = existingUser?.workspaceMemberships[0];
    if (existingMembership?.workspaceRole === "owner") {
      throw new ConflictException("The workspace owner already has full access.");
    }
    if (existingMembership?.accessStatus === "active") {
      throw new ConflictException(
        "This email already has an active manager membership in this workspace.",
      );
    }

    const now = new Date();
    const rawToken = generateOpaqueToken();
    const tokenHash = hashToken(rawToken);
    const expiresAt = new Date(now.getTime() + this.getInvitationTokenTtlMs());

    const invitation = await this.prisma.$transaction(async (tx) => {
      // Cancel any existing pending invitations for this email so repeated invites
      // do not leave duplicate usable links (FR-006).
      await tx.managerInvitation.updateMany({
        where: {
          workspaceId,
          recipientEmail: input.recipientEmail,
          invitationStatus: "pending",
        },
        data: {
          invitationStatus: "revoked",
          revision: { increment: 1 },
        },
      });

      const created = await tx.managerInvitation.create({
        data: {
          workspaceId,
          recipientEmail: input.recipientEmail,
          invitedByUserId,
          expiresAt,
          initialGrants: normalisedGrants as Prisma.InputJsonValue,
          invitationStatus: "pending",
        },
      });

      await tx.managerInvitationToken.create({
        data: {
          workspaceId,
          invitationId: created.id,
          tokenHash,
        },
      });

      return created;
    });

    this.mail.sendInvitation(input.recipientEmail, rawToken);

    return {
      id: invitation.id,
      workspaceId: invitation.workspaceId,
      recipientEmail: invitation.recipientEmail,
      invitationStatus: invitation.invitationStatus,
      expiresAt: invitation.expiresAt.toISOString(),
      initialGrants: normalisedGrants,
      createdAt: invitation.createdAt.toISOString(),
      ...(this.shouldExposeDevTokens() ? { devToken: rawToken } : {}),
    };
  }

  async resendInvitation(workspaceId: string, invitationId: string) {
    const invitation = await this.prisma.managerInvitation.findUnique({
      where: { workspaceId_id: { workspaceId, id: invitationId } },
    });

    if (!invitation) {
      throw new NotFoundException("Manager invitation not found.");
    }

    if (
      invitation.invitationStatus !== "pending" &&
      invitation.invitationStatus !== "expired"
    ) {
      throw new ConflictException(
        `Cannot resend invitation with status '${invitation.invitationStatus}'.`,
      );
    }

    const existingUser = await this.prisma.user.findUnique({
      where: { normalisedEmail: invitation.recipientEmail },
      include: {
        workspaceMemberships: {
          where: { workspaceId },
          select: { workspaceRole: true, accessStatus: true },
        },
      },
    });

    if (existingUser?.systemRole === "technical_administrator") {
      throw new BadRequestException(
        "Technical administrator accounts cannot be invited as managers.",
      );
    }

    const existingMembership = existingUser?.workspaceMemberships[0];
    if (existingMembership?.workspaceRole === "owner") {
      throw new ConflictException("The workspace owner already has full access.");
    }
    if (existingMembership?.accessStatus === "active") {
      throw new ConflictException(
        "This email already has an active manager membership in this workspace.",
      );
    }

    const parsedGrants = initialGrantsSchema.safeParse(invitation.initialGrants);
    if (!parsedGrants.success) {
      throw new ConflictException("Stored invitation grants are invalid.");
    }
    const normalisedGrants = this.normaliseInitialGrants(parsedGrants.data);
    await this.assertTargetsValid(workspaceId, normalisedGrants, false);

    const now = new Date();
    const rawToken = generateOpaqueToken();
    const tokenHash = hashToken(rawToken);
    const expiresAt = new Date(now.getTime() + this.getInvitationTokenTtlMs());

    const updated = await this.prisma.$transaction(async (tx) => {
      const claimed = await tx.managerInvitation.updateMany({
        where: {
          id: invitationId,
          workspaceId,
          invitationStatus: { in: ["pending", "expired"] },
        },
        data: {
          invitationStatus: "pending",
          expiresAt,
          revision: { increment: 1 },
        },
      });

      if (claimed.count !== 1) {
        throw new ConflictException("Invitation can no longer be resent.");
      }

      // Cancel any other pending invitations for the same email.
      await tx.managerInvitation.updateMany({
        where: {
          workspaceId,
          recipientEmail: invitation.recipientEmail,
          id: { not: invitationId },
          invitationStatus: "pending",
        },
        data: {
          invitationStatus: "revoked",
          revision: { increment: 1 },
        },
      });

      // Replace prior tokens so old invite links stop working immediately.
      await tx.managerInvitationToken.deleteMany({
        where: { workspaceId, invitationId },
      });

      await tx.managerInvitationToken.create({
        data: {
          workspaceId,
          invitationId,
          tokenHash,
        },
      });

      return tx.managerInvitation.findUniqueOrThrow({
        where: { id: invitationId },
      });
    });

    this.mail.sendInvitation(updated.recipientEmail, rawToken);

    return {
      id: updated.id,
      workspaceId: updated.workspaceId,
      recipientEmail: updated.recipientEmail,
      invitationStatus: updated.invitationStatus,
      expiresAt: updated.expiresAt.toISOString(),
      initialGrants: normalisedGrants,
      revision: updated.revision,
      ...(this.shouldExposeDevTokens() ? { devToken: rawToken } : {}),
    };
  }

  async listInvitations(workspaceId: string) {
    const now = new Date();
    const rows = await this.prisma.managerInvitation.findMany({
      where: { workspaceId },
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        workspaceId: true,
        recipientEmail: true,
        invitedByUserId: true,
        acceptedMembershipId: true,
        expiresAt: true,
        acceptedAt: true,
        initialGrants: true,
        invitationStatus: true,
        createdAt: true,
        updatedAt: true,
        revision: true,
      },
    });

    return rows.map((row) => ({
      ...row,
      invitationStatus:
        row.invitationStatus === "pending" && row.expiresAt <= now
          ? "expired"
          : row.invitationStatus,
      expiresAt: row.expiresAt.toISOString(),
      acceptedAt: row.acceptedAt ? row.acceptedAt.toISOString() : null,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    }));
  }

  async revokeInvitation(workspaceId: string, invitationId: string) {
    const invitation = await this.prisma.managerInvitation.findUnique({
      where: { workspaceId_id: { workspaceId, id: invitationId } },
      select: { id: true, invitationStatus: true },
    });

    if (!invitation) {
      throw new NotFoundException("Manager invitation not found.");
    }

    if (invitation.invitationStatus !== "pending") {
      throw new ConflictException(
        `Cannot revoke invitation with status '${invitation.invitationStatus}'.`,
      );
    }

    const updated = await this.prisma.managerInvitation.updateMany({
      where: {
        id: invitationId,
        workspaceId,
        invitationStatus: "pending",
      },
      data: {
        invitationStatus: "revoked",
        revision: { increment: 1 },
      },
    });

    if (updated.count !== 1) {
      throw new ConflictException("Invitation is no longer pending.");
    }

    return { id: invitationId, invitationStatus: "revoked" };
  }

  async acceptInvitation(
    input: AcceptInvitationInput,
    authHeader?: string,
  ): Promise<
    | (AuthSessionResponse & {
        acceptedInvitationId: string;
        workspaceId: string;
        membershipId: string;
      })
    | {
        acceptedInvitationId: string;
        workspaceId: string;
        membershipId: string;
        memberships: Awaited<ReturnType<AuthService["loadActiveMemberships"]>>;
      }
  > {
    let authenticated: AuthenticatedSessionContext | null = null;
    if (authHeader !== undefined) {
      const match = /^Bearer\s+(\S+)$/i.exec(authHeader.trim());
      if (!match) {
        throw new UnauthorizedException(
          "Authorization header must use Bearer token format.",
        );
      }
      authenticated = await this.authService.authenticateBearerToken(match[1]);
    }

    const now = new Date();
    const tokenHash = hashToken(input.token);
    let pendingUserId: string | null = null;

    const tokenRecord = await this.prisma.managerInvitationToken.findUnique({
      where: { tokenHash },
      include: {
        invitation: {
          include: {
            workspace: true,
            invitedByMembership: true,
          },
        },
      },
    });

    if (!tokenRecord) {
      throw new UnauthorizedException("Invalid or expired invitation token.");
    }

    const { invitation } = tokenRecord;

    if (invitation.invitationStatus === "accepted") {
      throw new ConflictException("This invitation has already been accepted.");
    }
    if (invitation.invitationStatus === "revoked") {
      throw new ForbiddenException("This invitation has been revoked.");
    }
    if (invitation.invitationStatus === "expired") {
      throw new UnauthorizedException("This invitation has expired.");
    }
    if (invitation.expiresAt <= now) {
      await this.prisma.managerInvitation.updateMany({
        where: {
          id: invitation.id,
          invitationStatus: "pending",
          expiresAt: { lte: now },
        },
        data: {
          invitationStatus: "expired",
          revision: { increment: 1 },
        },
      });
      throw new UnauthorizedException("This invitation has expired.");
    }

    if (invitation.workspace.status !== "active") {
      throw new ConflictException("The target workspace is not active.");
    }

    if (
      invitation.invitedByMembership.accessStatus !== "active" ||
      invitation.invitedByMembership.workspaceRole !== "owner"
    ) {
      throw new ForbiddenException(
        "The issuing owner no longer has active authority for this workspace.",
      );
    }

    if (authenticated) {
      if (authenticated.user.systemRole === "technical_administrator") {
        throw new ForbiddenException(
          "Technical administrator accounts cannot accept operational memberships.",
        );
      }
      if (authenticated.user.normalisedEmail !== invitation.recipientEmail) {
        throw new ForbiddenException(
          "This invitation was issued for a different email address.",
        );
      }
    } else {
      const existingUser = await this.prisma.user.findUnique({
        where: { normalisedEmail: invitation.recipientEmail },
        select: { id: true, accountStatus: true },
      });

      // A pending account cannot sign in. The invitation link proves ownership of the
      // inbox, so the invitee takes the account over with their own name and password.
      if (existingUser && existingUser.accountStatus !== "pending") {
        throw new UnauthorizedException(
          "An account already exists for this email. Please sign in and accept the invitation while authenticated.",
        );
      }

      pendingUserId = existingUser?.id ?? null;

      if (!input.name || !input.password) {
        throw new BadRequestException(
          "Both 'name' and 'password' are required when creating a new manager account from an invitation.",
        );
      }
    }

    const parsedGrants = initialGrantsSchema.safeParse(invitation.initialGrants);
    if (!parsedGrants.success) {
      throw new ConflictException("Stored invitation grants are invalid.");
    }
    const normalisedGrants = this.normaliseInitialGrants(parsedGrants.data);
    await this.assertTargetsValid(invitation.workspaceId, normalisedGrants, true);

    try {
      if (!authenticated) {
        const passwordHash = await hashPassword(input.password!);
        const rawSessionToken = generateOpaqueToken();
        const sessionTokenHash = hashToken(rawSessionToken);
        const expiresAt = new Date(now.getTime() + this.getSessionTtlMs());
        const offlineExpiresAt = this.computeOfflineExpiresAt(now, expiresAt);

        const result = await this.prisma.$transaction(async (tx) => {
          const account = {
            name: input.name!,
            emailVerifiedAt: now,
            accountStatus: "active",
          } as const;

          let user;
          if (pendingUserId) {
            const claimed = await tx.user.updateMany({
              where: { id: pendingUserId, accountStatus: "pending" },
              data: { ...account, revision: { increment: 1 } },
            });
            if (claimed.count !== 1) {
              throw new ConflictException("This account changed. Please try again.");
            }
            await tx.authChallenge.updateMany({
              where: { userId: pendingUserId, consumedAt: null },
              data: { consumedAt: now },
            });
            user = await tx.user.findUniqueOrThrow({ where: { id: pendingUserId } });
          } else {
            user = await tx.user.create({
              data: {
                ...account,
                normalisedEmail: invitation.recipientEmail,
                systemRole: "standard",
              },
            });
          }

          const credential = { passwordHash, passwordUpdatedAt: now };
          await tx.userCredential.upsert({
            where: { userId: user.id },
            create: { userId: user.id, ...credential },
            update: credential,
          });

          const membership = await tx.workspaceMembership.create({
            data: {
              workspaceId: invitation.workspaceId,
              userId: user.id,
              workspaceRole: "manager",
              accessStatus: "active",
            },
          });

          await this.insertScopeRows(
            tx,
            invitation.workspaceId,
            membership.id,
            normalisedGrants,
          );

          const claimed = await tx.managerInvitation.updateMany({
            where: {
              id: invitation.id,
              invitationStatus: "pending",
              expiresAt: { gt: now },
            },
            data: {
              invitationStatus: "accepted",
              acceptedMembershipId: membership.id,
              acceptedAt: now,
              revision: { increment: 1 },
            },
          });

          if (claimed.count !== 1) {
            throw new ConflictException(
              "This invitation has already been used, revoked, or expired.",
            );
          }

          await tx.managerInvitation.updateMany({
            where: {
              workspaceId: invitation.workspaceId,
              recipientEmail: invitation.recipientEmail,
              id: { not: invitation.id },
              invitationStatus: "pending",
            },
            data: {
              invitationStatus: "revoked",
              revision: { increment: 1 },
            },
          });

          const session = await tx.authSession.create({
            data: {
              userId: user.id,
              tokenHash: sessionTokenHash,
              deviceLabel: input.deviceLabel ?? null,
              lastValidatedAt: now,
              offlineExpiresAt,
              expiresAt,
            },
          });

          return { user, membership, session };
        });

        const memberships = await this.authService.loadActiveMemberships(
          result.user.id,
        );

        return {
          acceptedInvitationId: invitation.id,
          workspaceId: invitation.workspaceId,
          membershipId: result.membership.id,
          sessionToken: rawSessionToken,
          expiresAt: result.session.expiresAt.toISOString(),
          sessionValidation: formatSessionValidation(
            now,
            result.session.lastValidatedAt,
            result.session.offlineExpiresAt,
          ),
          user: {
            id: result.user.id,
            name: result.user.name,
            normalisedEmail: result.user.normalisedEmail,
            emailVerifiedAt: result.user.emailVerifiedAt,
            accountStatus: result.user.accountStatus,
            systemRole: result.user.systemRole,
          },
          memberships,
        };
      }

      const membership = await this.prisma.$transaction(async (tx) => {
        const existing = await tx.workspaceMembership.findUnique({
          where: {
            workspaceId_userId: {
              workspaceId: invitation.workspaceId,
              userId: authenticated.user.id,
            },
          },
        });

        let activeMembership;
        if (existing) {
          if (existing.workspaceRole === "owner") {
            throw new ConflictException("The workspace owner already has full access.");
          }
          if (existing.accessStatus === "active") {
            throw new ConflictException(
              "You already have an active membership in this workspace.",
            );
          }

          activeMembership = await tx.workspaceMembership.update({
            where: { id: existing.id },
            data: {
              accessStatus: "active",
              revokedAt: null,
              revision: { increment: 1 },
            },
          });

          await tx.accessGrant.deleteMany({
            where: {
              workspaceId: invitation.workspaceId,
              membershipId: existing.id,
            },
          });
          await tx.workerAvailability.deleteMany({
            where: {
              workspaceId: invitation.workspaceId,
              membershipId: existing.id,
            },
          });
        } else {
          activeMembership = await tx.workspaceMembership.create({
            data: {
              workspaceId: invitation.workspaceId,
              userId: authenticated.user.id,
              workspaceRole: "manager",
              accessStatus: "active",
            },
          });
        }

        await this.insertScopeRows(
          tx,
          invitation.workspaceId,
          activeMembership.id,
          normalisedGrants,
        );

        const claimed = await tx.managerInvitation.updateMany({
          where: {
            id: invitation.id,
            invitationStatus: "pending",
            expiresAt: { gt: now },
          },
          data: {
            invitationStatus: "accepted",
            acceptedMembershipId: activeMembership.id,
            acceptedAt: now,
            revision: { increment: 1 },
          },
        });

        if (claimed.count !== 1) {
          throw new ConflictException(
            "This invitation has already been used, revoked, or expired.",
          );
        }

        await tx.managerInvitation.updateMany({
          where: {
            workspaceId: invitation.workspaceId,
            recipientEmail: invitation.recipientEmail,
            id: { not: invitation.id },
            invitationStatus: "pending",
          },
          data: {
            invitationStatus: "revoked",
            revision: { increment: 1 },
          },
        });

        return activeMembership;
      });

      const memberships = await this.authService.loadActiveMemberships(
        authenticated.user.id,
      );

      return {
        acceptedInvitationId: invitation.id,
        workspaceId: invitation.workspaceId,
        membershipId: membership.id,
        memberships,
      };
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === "P2002"
      ) {
        throw new ConflictException(
          "An account or membership for this invitation already exists.",
        );
      }
      throw error;
    }
  }

  private async insertScopeRows(
    tx: Prisma.TransactionClient,
    workspaceId: string,
    membershipId: string,
    grants: ReturnType<WorkspaceService["normaliseInitialGrants"]>,
  ) {
    const grantRows = grants.propertyGrants.flatMap((entry) =>
      entry.operationCodes.map((operationCode) => ({
        workspaceId,
        membershipId,
        propertyId: entry.propertyId,
        operationCode,
      })),
    );

    if (grantRows.length > 0) {
      await tx.accessGrant.createMany({ data: grantRows });
    }

    if (grants.workerIds.length > 0) {
      await tx.workerAvailability.createMany({
        data: grants.workerIds.map((workerId) => ({
          workspaceId,
          membershipId,
          workerId,
        })),
      });
    }
  }

  async listMemberships(workspaceId: string) {
    const rows = await this.prisma.workspaceMembership.findMany({
      where: { workspaceId },
      include: {
        user: {
          select: {
            id: true,
            name: true,
            normalisedEmail: true,
            accountStatus: true,
            emailVerifiedAt: true,
          },
        },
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
        workspaceRole: row.workspaceRole,
        accessStatus: row.accessStatus,
        revokedAt: row.revokedAt ? row.revokedAt.toISOString() : null,
        revision: row.revision,
        user: row.user,
        propertyGrants: [...grouped.entries()].map(([propertyId, operationCodes]) => ({
          propertyId,
          operationCodes: operationCodes.sort(),
        })),
        availableWorkerIds: row.workerAvailability.map((w) => w.workerId),
      };
    });
  }

  async revokeMembership(workspaceId: string, membershipId: string) {
    const now = new Date();

    return this.prisma.$transaction(async (tx) => {
      const membership = await tx.workspaceMembership.findUnique({
        where: { workspaceId_id: { workspaceId, id: membershipId } },
        include: { user: { select: { normalisedEmail: true } } },
      });

      if (!membership) {
        throw new NotFoundException("Workspace membership not found.");
      }

      if (membership.workspaceRole === "owner") {
        throw new ForbiddenException(
          "Owner membership cannot be modified or revoked through manager delegation routes.",
        );
      }

      if (membership.accessStatus === "revoked") {
        throw new ConflictException("Membership is already revoked.");
      }

      const updated = await tx.workspaceMembership.update({
        where: { id: membership.id },
        data: {
          accessStatus: "revoked",
          revokedAt: now,
          revision: { increment: 1 },
        },
      });

      await tx.managerInvitation.updateMany({
        where: {
          workspaceId,
          recipientEmail: membership.user.normalisedEmail,
          invitationStatus: "pending",
        },
        data: {
          invitationStatus: "revoked",
          revision: { increment: 1 },
        },
      });

      return {
        id: updated.id,
        workspaceId: updated.workspaceId,
        accessStatus: updated.accessStatus,
        revokedAt: updated.revokedAt!.toISOString(),
        revision: updated.revision,
      };
    });
  }

  async replacePropertyGrants(
    workspaceId: string,
    membershipId: string,
    propertyId: string,
    input: UpdatePropertyGrantsInput,
  ) {
    const membership = await this.getManagerMembershipInWorkspace(
      workspaceId,
      membershipId,
    );

    if (membership.accessStatus !== "active") {
      throw new ConflictException("Grants can only be updated for active memberships.");
    }

    const check = validatePropertyOperationSet(input.operationCodes);
    if (!check.ok) {
      throw new BadRequestException(check.reason);
    }

    const property = await this.prisma.property.findUnique({
      where: { workspaceId_id: { workspaceId, id: propertyId } },
      select: { id: true, archivedAt: true },
    });

    if (!property || property.archivedAt !== null) {
      throw new BadRequestException(
        "Property is invalid, archived, or outside this workspace.",
      );
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.accessGrant.deleteMany({
        where: { workspaceId, membershipId: membership.id, propertyId },
      });

      await tx.accessGrant.createMany({
        data: check.normalised.map((operationCode) => ({
          workspaceId,
          membershipId: membership.id,
          propertyId,
          operationCode,
        })),
      });
    });

    return {
      workspaceId,
      membershipId: membership.id,
      propertyId,
      operationCodes: [...check.normalised].sort(),
    };
  }

  async removePropertyGrants(
    workspaceId: string,
    membershipId: string,
    propertyId: string,
  ) {
    const membership = await this.getManagerMembershipInWorkspace(
      workspaceId,
      membershipId,
    );

    const deleted = await this.prisma.accessGrant.deleteMany({
      where: { workspaceId, membershipId: membership.id, propertyId },
    });

    if (deleted.count === 0) {
      throw new NotFoundException("No grants found for that manager and property.");
    }

    return {
      workspaceId,
      membershipId: membership.id,
      propertyId,
      removedCount: deleted.count,
    };
  }

  async addWorkerAvailability(
    workspaceId: string,
    membershipId: string,
    workerId: string,
  ) {
    const membership = await this.getManagerMembershipInWorkspace(
      workspaceId,
      membershipId,
    );

    if (membership.accessStatus !== "active") {
      throw new ConflictException(
        "Worker availability can only be assigned to active memberships.",
      );
    }

    const worker = await this.prisma.worker.findUnique({
      where: { workspaceId_id: { workspaceId, id: workerId } },
      select: { id: true, archivedAt: true },
    });

    if (!worker || worker.archivedAt !== null) {
      throw new BadRequestException(
        "Worker is invalid, archived, or outside this workspace.",
      );
    }

    const record = await this.prisma.workerAvailability.upsert({
      where: {
        membershipId_workerId: { membershipId: membership.id, workerId },
      },
      create: {
        workspaceId,
        membershipId: membership.id,
        workerId,
      },
      update: {},
    });

    return {
      id: record.id,
      workspaceId: record.workspaceId,
      membershipId: record.membershipId,
      workerId: record.workerId,
    };
  }

  async removeWorkerAvailability(
    workspaceId: string,
    membershipId: string,
    workerId: string,
  ) {
    const membership = await this.getManagerMembershipInWorkspace(
      workspaceId,
      membershipId,
    );

    const deleted = await this.prisma.workerAvailability.deleteMany({
      where: { workspaceId, membershipId: membership.id, workerId },
    });

    if (deleted.count === 0) {
      throw new NotFoundException(
        "Worker availability entry not found for that manager.",
      );
    }

    return {
      workspaceId,
      membershipId: membership.id,
      workerId,
      removed: true,
    };
  }
}