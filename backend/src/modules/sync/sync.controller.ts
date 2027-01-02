import {
  BadRequestException,
  Body,
  Controller,
  Get,
  HttpCode,
  Inject,
  Param,
  Post,
  Query,
  Req,
  UseGuards,
} from "@nestjs/common";
import { validateSyncPullQuery, validateSyncPushRequest } from "@app/shared";
import { AuthGuard } from "../auth/auth.guards";
import type { AuthenticatedRequest } from "../auth/auth.types";
import { AccessPolicyGuard, RequireWorkspaceMember } from "../workspace/access-policy.guard";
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

  @Get("pull")
  pull(
    @Param("workspaceId") workspaceId: string,
    @Req() req: AuthenticatedRequest,
    @Query() query: unknown,
  ) {
    const parsed = validateSyncPullQuery(query);
    if (!parsed.ok) throw new BadRequestException(parsed.error);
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
    return this.service.push(workspaceId.toLowerCase(), req.auth, parsed.data);
  }
}
