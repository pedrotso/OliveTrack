import {
  Body,
  Controller,
  Get,
  Inject,
  Param,
  ParseUUIDPipe,
  Put,
  Query,
  Req,
  UseGuards,
} from "@nestjs/common";
import { p5DateSchema } from "@app/shared";
import { AuthGuard } from "../auth/auth.guards";
import type { AuthenticatedRequest } from "../auth/auth.types";
import { parseBody } from "../auth/auth.validation";
import {
  AccessPolicyGuard,
  RequireWorkspaceMember,
} from "../workspace/access-policy.guard";
import { WorkPlanQueryDto, WorkPlanSaveDto } from "./planning.dto";
import { PlanningService } from "./planning.service";

@Controller("workspace/:workspaceId")
@UseGuards(AuthGuard, AccessPolicyGuard)
@RequireWorkspaceMember()
export class PlanningController {
  constructor(@Inject(PlanningService) readonly service: PlanningService) {}

  @Get("plans")
  list(
    @Param("workspaceId", ParseUUIDPipe) workspaceId: string,
    @Req() req: AuthenticatedRequest,
    @Query() query: unknown,
  ) {
    return this.service.list(
      workspaceId,
      req.auth,
      parseBody(WorkPlanQueryDto.schema, query),
    );
  }

  @Get("plans/:planId")
  get(
    @Param("workspaceId", ParseUUIDPipe) workspaceId: string,
    @Param("planId", ParseUUIDPipe) planId: string,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.service.get(workspaceId, planId, req.auth);
  }

  @Put("campaigns/:campaignId/plans/:workDate")
  saveForDay(
    @Param("workspaceId", ParseUUIDPipe) workspaceId: string,
    @Param("campaignId", ParseUUIDPipe) campaignId: string,
    @Param("workDate") rawWorkDate: string,
    @Req() req: AuthenticatedRequest,
    @Body() body: unknown,
  ) {
    const workDate = parseBody(p5DateSchema, rawWorkDate);
    const input = parseBody(WorkPlanSaveDto.schema, body);
    return this.service.saveForDay(
      workspaceId,
      campaignId,
      workDate,
      req.auth,
      input,
    );
  }
}
