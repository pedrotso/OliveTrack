import type { AccountStatus, SystemRole, WorkspaceRole } from "@prisma/client";
import type { Request } from "express";

export interface AuthenticatedUserSummary {
  id: string;
  name: string;
  normalisedEmail: string;
  emailVerifiedAt: Date | null;
  accountStatus: AccountStatus;
  systemRole: SystemRole;
}

export interface SessionValidationInfo {
  serverTime: string;
  lastValidatedAt: string;
  offlineExpiresAt: string;
}

export interface AuthenticatedSessionContext {
  session: {
    id: string;
    deviceLabel: string | null;
    lastValidatedAt: Date;
    offlineExpiresAt: Date;
    expiresAt: Date;
  };
  user: AuthenticatedUserSummary;
}

export interface AuthenticatedRequest extends Request {
  auth: AuthenticatedSessionContext;
}

export interface PropertyGrantSummary {
  propertyId: string;
  operationCodes: string[];
}

export interface ActiveMembershipSummary {
  id: string;
  workspaceId: string;
  workspaceName: string;
  businessTimezone: string;
  workspaceRole: WorkspaceRole;
  propertyGrants: PropertyGrantSummary[];
  availableWorkerIds: string[];
}

export interface AuthSessionResponse {
  sessionToken: string;
  expiresAt: string;
  sessionValidation: SessionValidationInfo;
  user: AuthenticatedUserSummary;
  memberships: ActiveMembershipSummary[];
}

export function formatSessionValidation(
  serverNow: Date,
  lastValidatedAt: Date,
  offlineExpiresAt: Date,
): SessionValidationInfo {
  return {
    serverTime: serverNow.toISOString(),
    lastValidatedAt: lastValidatedAt.toISOString(),
    offlineExpiresAt: offlineExpiresAt.toISOString(),
  };
}