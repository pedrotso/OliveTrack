import {
  BadRequestException,
  Body,
  Controller,
  HttpCode,
  Inject,
  Param,
  Post,
  Req,
  UseGuards,
} from "@nestjs/common";
import { validateSyncPushRequest } from "@app/shared";
import { AuthGuard } from "../auth/auth.guards";
import type { AuthenticatedRequest } from "../auth/auth.types";
import { AccessPolicyGuard, RequireWorkspaceMember } from "../workspace/access-policy.guard";
import { SyncService } from "./sync.service";

@Controller("workspace/:workspaceId/sync")
@UseGuards(AuthGuard, AccessPolicyGuard)
@RequireWorkspaceMember()
export class SyncController {
  constructor(@Inject(SyncService) readonly service: SyncService) {}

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
