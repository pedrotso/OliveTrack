import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Inject,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Req,
  UseGuards,
} from "@nestjs/common";
import { AuthGuard } from "../auth/auth.guards";
import type { AuthenticatedRequest } from "../auth/auth.types";
import { parseBody } from "../auth/auth.validation";
import {
  AccessPolicyGuard,
  RequireWorkspaceMember,
} from "../workspace/access-policy.guard";
import {
  CampaignCloseDto,
  CampaignCreateDto,
  CampaignStartDto,
  CampaignUpdateDto,
} from "./campaign.dto";
import { CampaignService } from "./campaign.service";

@Controller("workspace/:workspaceId/campaigns")
@UseGuards(AuthGuard, AccessPolicyGuard)
@RequireWorkspaceMember()
export class CampaignController {
  constructor(@Inject(CampaignService) readonly service: CampaignService) {}

  @Get()
  list(
    @Param("workspaceId") workspaceId: string,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.service.list(workspaceId, req.auth);
  }

  @Get(":campaignId")
  get(
    @Param("workspaceId") workspaceId: string,
    @Param("campaignId", ParseUUIDPipe) campaignId: string,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.service.get(workspaceId, campaignId, req.auth);
  }

  @Post()
  create(
    @Param("workspaceId") workspaceId: string,
    @Req() req: AuthenticatedRequest,
    @Body() body: unknown,
  ) {
    return this.service.create(
      workspaceId,
      req.auth,
      parseBody(CampaignCreateDto.schema, body),
    );
  }

  @Patch(":campaignId")
  update(
    @Param("workspaceId") workspaceId: string,
    @Param("campaignId", ParseUUIDPipe) campaignId: string,
    @Req() req: AuthenticatedRequest,
    @Body() body: unknown,
  ) {
    return this.service.update(
      workspaceId,
      campaignId,
      req.auth,
      parseBody(CampaignUpdateDto.schema, body),
    );
  }

  @Post(":campaignId/start")
  @HttpCode(HttpStatus.OK)
  start(
    @Param("workspaceId") workspaceId: string,
    @Param("campaignId", ParseUUIDPipe) campaignId: string,
    @Req() req: AuthenticatedRequest,
    @Body() body: unknown,
  ) {
    return this.service.start(
      workspaceId,
      campaignId,
      req.auth,
      parseBody(CampaignStartDto.schema, body),
    );
  }

  @Post(":campaignId/close")
  @HttpCode(HttpStatus.OK)
  close(
    @Param("workspaceId") workspaceId: string,
    @Param("campaignId", ParseUUIDPipe) campaignId: string,
    @Req() req: AuthenticatedRequest,
    @Body() body: unknown,
  ) {
    return this.service.close(
      workspaceId,
      campaignId,
      req.auth,
      parseBody(CampaignCloseDto.schema, body),
    );
  }
}
