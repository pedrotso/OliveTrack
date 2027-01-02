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
  Query,
  Req,
  UseGuards,
} from "@nestjs/common";
import { validateSyncPullQuery, validateSyncPushRequest } from "@app/shared";
import { AuthGuard } from "../auth/auth.guards";
import type { AuthenticatedRequest } from "../auth/auth.types";
import { AccessPolicyGuard, RequireWorkspaceMember } from "../workspace/access-policy.guard";
import { assertSupportedClient } from "./client-version";
import { SyncPullService } from "./sync-pull.service";
import { SyncService } from "./sync.service";

@Controller("workspace/:workspaceId/sync")
@UseGuards(AuthGuard, AccessPolicyGuard)
@RequireWorkspaceMember()
export class SyncController {
  constructor(
    @Inject(SyncService) readonly service: SyncService,
    @Inject(SyncPullService) private readonly pullService: SyncPullService,
  ) {}

  /** Asked after a timeout, before sending the operation again. */
  @Get("operations/:operationId")
  status(
    @Param("workspaceId") workspaceId: string,
    @Param("operationId", ParseUUIDPipe) operationId: string,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.service.status(workspaceId.toLowerCase(), req.auth, operationId.toLowerCase());
  }

  @Get("pull")
  pull(
    @Param("workspaceId") workspaceId: string,
    @Req() req: AuthenticatedRequest,
    @Query() query: unknown,
  ) {
    const parsed = validateSyncPullQuery(query);
    if (!parsed.ok) throw new BadRequestException(parsed.error);
    assertSupportedClient(parsed.data.clientVersion);
    return this.pullService.pull(workspaceId.toLowerCase(), req.auth, parsed.data);
  }

  @Post("push")
  @HttpCode(200)
  push(
    @Param("workspaceId") workspaceId: string,
    @Req() req: AuthenticatedRequest,
    @Body() body: unknown,
  ) {
    const parsed = validateSyncPushRequest(body);
    if (!parsed.ok) throw new BadRequestException(parsed.error);
    assertSupportedClient(parsed.data.clientVersion);
    return this.service.push(workspaceId.toLowerCase(), req.auth, parsed.data);
  }
}
