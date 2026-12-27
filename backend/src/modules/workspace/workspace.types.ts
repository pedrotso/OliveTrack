import type { WorkspaceRole } from "@prisma/client";
import type { AuthenticatedRequest } from "../auth/auth.types";

export interface WorkspaceAccessContext {
  workspaceId: string;
  membershipId: string;
  workspaceRole: WorkspaceRole;
  propertyId?: string;
}

export interface WorkspaceAuthorizedRequest extends AuthenticatedRequest {
  workspaceAccess: WorkspaceAccessContext;
}