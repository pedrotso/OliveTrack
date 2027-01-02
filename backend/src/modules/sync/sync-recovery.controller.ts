import {
  BadRequestException,
  Body,
  Controller,
  Get,
  HttpCode,
  Inject,
  Param,
  ParseUUIDPipe,
  Post,
  Req,
  UseGuards,
} from "@nestjs/common";
import { validateSyncPushRequest } from "@app/shared";
import { AuthGuard } from "../auth/auth.guards";
import type { AuthenticatedRequest } from "../auth/auth.types";
import { assertSupportedClient } from "./client-version";
import { SyncRecoveryService } from "./sync-recovery.service";

/**
 * No workspace access guard here: a revoked manager must be able to submit.
 * Every method of the service checks who the caller is.
 */
@Controller("workspace/:workspaceId/sync/recovery")
@UseGuards(AuthGuard)
export class SyncRecoveryController {
  constructor(@Inject(SyncRecoveryService) private readonly service: SyncRecoveryService) {}

  @Post()
  @HttpCode(200)
  submit(
    @Param("workspaceId", ParseUUIDPipe) workspaceId: string,
    @Req() req: AuthenticatedRequest,
    @Body() body: unknown,
  ) {
    const parsed = validateSyncPushRequest(body);
    if (!parsed.ok) throw new BadRequestException(parsed.error);
    assertSupportedClient(parsed.data.clientVersion);
    return this.service.submit(workspaceId.toLowerCase(), req.auth, parsed.data);
  }

  @Get()
  list(@Param("workspaceId", ParseUUIDPipe) workspaceId: string, @Req() req: AuthenticatedRequest) {
    return this.service.listPending(workspaceId.toLowerCase(), req.auth);
  }

  @Post(":id/accept")
  @HttpCode(200)
  accept(
    @Param("workspaceId", ParseUUIDPipe) workspaceId: string,
    @Param("id", ParseUUIDPipe) id: string,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.service.accept(workspaceId.toLowerCase(), req.auth, id);
  }

  @Post(":id/reject")
  @HttpCode(200)
  reject(
    @Param("workspaceId", ParseUUIDPipe) workspaceId: string,
    @Param("id", ParseUUIDPipe) id: string,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.service.reject(workspaceId.toLowerCase(), req.auth, id);
  }
}
