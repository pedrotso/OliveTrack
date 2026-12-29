import {
  Body,
  Controller,
  Get,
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
  WorkerArchiveDto,
  WorkerCreateDto,
  WorkerUpdateDto,
} from "./worker.dto";
import { WorkerService } from "./worker.service";

@Controller("workspace/:workspaceId/workers")
@UseGuards(AuthGuard, AccessPolicyGuard)
@RequireWorkspaceMember()
export class WorkerController {
  constructor(@Inject(WorkerService) readonly service: WorkerService) {}

  @Get()
  list(
    @Param("workspaceId") workspaceId: string,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.service.list(workspaceId, req.auth);
  }

  @Get(":workerId")
  get(
    @Param("workspaceId") workspaceId: string,
    @Param("workerId", ParseUUIDPipe) workerId: string,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.service.get(workspaceId, workerId, req.auth);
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
      parseBody(WorkerCreateDto.schema, body),
    );
  }

  @Patch(":workerId")
  update(
    @Param("workspaceId") workspaceId: string,
    @Param("workerId", ParseUUIDPipe) workerId: string,
    @Req() req: AuthenticatedRequest,
    @Body() body: unknown,
  ) {
    return this.service.update(
      workspaceId,
      workerId,
      req.auth,
      parseBody(WorkerUpdateDto.schema, body),
    );
  }

  @Post(":workerId/archive")
  archive(
    @Param("workspaceId") workspaceId: string,
    @Param("workerId", ParseUUIDPipe) workerId: string,
    @Req() req: AuthenticatedRequest,
    @Body() body: unknown,
  ) {
    return this.service.archive(
      workspaceId,
      workerId,
      req.auth,
      parseBody(WorkerArchiveDto.schema, body),
    );
  }
}
