import {
  type CanActivate,
  type ExecutionContext,
  ForbiddenException,
  Injectable,
  SetMetadata,
  UnauthorizedException,
  Inject,
} from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import type { SystemRole } from "@prisma/client";
import { AuthService } from "./auth.service";
import type { AuthenticatedRequest } from "./auth.types";

export const REQUIRED_SYSTEM_ROLES_KEY = "requiredSystemRoles";

export const RequireSystemRole = (...roles: SystemRole[]) =>
  SetMetadata(REQUIRED_SYSTEM_ROLES_KEY, roles);

@Injectable()
export class AuthGuard implements CanActivate {
  constructor(@Inject(AuthService) private readonly authService: AuthService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const authHeader = request.headers.authorization;

    if (typeof authHeader !== "string") {
      throw new UnauthorizedException("Missing Authorization header.");
    }

    const match = /^Bearer\s+(\S+)$/i.exec(authHeader.trim());
    if (!match) {
      throw new UnauthorizedException("Authorization header must use Bearer token format.");
    }

    request.auth = await this.authService.authenticateBearerToken(match[1]);
    return true;
  }
}

@Injectable()
export class SystemRoleGuard implements CanActivate {
  constructor(@Inject(Reflector) private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const requiredRoles = this.reflector.getAllAndOverride<SystemRole[] | undefined>(
      REQUIRED_SYSTEM_ROLES_KEY,
      [context.getHandler(), context.getClass()],
    );

    if (!requiredRoles || requiredRoles.length === 0) {
      return true;
    }

    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    if (!request.auth) {
      throw new UnauthorizedException("Authentication is required.");
    }

    if (!requiredRoles.includes(request.auth.user.systemRole)) {
      throw new ForbiddenException("Insufficient system role.");
    }

    return true;
  }
}