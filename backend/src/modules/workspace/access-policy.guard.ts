import {
  BadRequestException,
  type CanActivate,
  type ExecutionContext,
  Inject,
  Injectable,
  SetMetadata,
  UnauthorizedException,
} from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import { z } from "zod";
import type { OperationCode } from "../auth/auth.permissions";
import { WorkspaceService } from "./workspace.service";
import type { WorkspaceAuthorizedRequest } from "./workspace.types";

export const WORKSPACE_POLICY_KEY = "workspacePolicy";

export interface WorkspacePolicyMetadata {
  ownerOnly?: boolean;
  operationCode?: OperationCode;
  propertyParam?: string;
}

const uuidSchema = z.uuid();

export const RequireWorkspaceOwner = () =>
  SetMetadata(WORKSPACE_POLICY_KEY, { ownerOnly: true } satisfies WorkspacePolicyMetadata);

export const RequireWorkspaceMember = () =>
  SetMetadata(WORKSPACE_POLICY_KEY, {} satisfies WorkspacePolicyMetadata);

export const RequireWorkspaceOperation = (
  operationCode: OperationCode,
  propertyParam = "propertyId",
) =>
  SetMetadata(WORKSPACE_POLICY_KEY, {
    operationCode,
    propertyParam,
  } satisfies WorkspacePolicyMetadata);

function readStringValue(value: unknown): string | undefined {
  if (typeof value === "string" && value.trim().length > 0) {
    return value.trim();
  }
  if (Array.isArray(value) && typeof value[0] === "string" && value[0].trim().length > 0) {
    return value[0].trim();
  }
  return undefined;
}

@Injectable()
export class AccessPolicyGuard implements CanActivate {
  constructor(
    @Inject(Reflector) private readonly reflector: Reflector,
    @Inject(WorkspaceService) private readonly workspaceService: WorkspaceService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const policy = this.reflector.getAllAndOverride<
      WorkspacePolicyMetadata | undefined
    >(WORKSPACE_POLICY_KEY, [context.getHandler(), context.getClass()]);

    if (!policy) {
      return true;
    }

    const request = context.switchToHttp().getRequest<WorkspaceAuthorizedRequest>();
    if (!request.auth) {
      throw new UnauthorizedException("Authentication is required.");
    }

    const rawWorkspaceId = readStringValue(request.params?.workspaceId);
    const parsedWorkspaceId = uuidSchema.safeParse(rawWorkspaceId);
    if (!parsedWorkspaceId.success) {
      throw new BadRequestException("Route parameter 'workspaceId' must be a valid UUID.");
    }

    let propertyId: string | undefined;
    if (policy.operationCode) {
      const paramName = policy.propertyParam ?? "propertyId";
      const bodyObj =
        request.body && typeof request.body === "object"
          ? (request.body as Record<string, unknown>)
          : undefined;
      const rawPropertyId =
        readStringValue(request.params?.[paramName]) ??
        readStringValue(request.query?.[paramName]) ??
        readStringValue(bodyObj?.[paramName]);

      if (rawPropertyId !== undefined) {
        const parsedPropertyId = uuidSchema.safeParse(rawPropertyId);
        if (!parsedPropertyId.success) {
          throw new BadRequestException(`Parameter '${paramName}' must be a valid UUID.`);
        }
        propertyId = parsedPropertyId.data;
      }
    }

    request.workspaceAccess = await this.workspaceService.assertWorkspaceAccess(
      request.auth,
      parsedWorkspaceId.data,
      {
        ownerOnly: policy.ownerOnly,
        operationCode: policy.operationCode,
        propertyId,
      },
    );

    return true;
  }
}