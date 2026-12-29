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
  ParcelArchiveDto,
  ParcelCreateDto,
  ParcelUpdateDto,
  PropertyArchiveDto,
  PropertyCreateDto,
  PropertyUpdateDto,
} from "./property.dto";
import { PropertyService } from "./property.service";

@Controller("workspace/:workspaceId/properties")
@UseGuards(AuthGuard, AccessPolicyGuard)
@RequireWorkspaceMember()
export class PropertyController {
  constructor(@Inject(PropertyService) readonly service: PropertyService) {}

  @Get()
  list(
    @Param("workspaceId") workspaceId: string,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.service.list(workspaceId, req.auth);
  }

  @Get(":propertyId")
  get(
    @Param("workspaceId") workspaceId: string,
    @Param("propertyId", ParseUUIDPipe) propertyId: string,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.service.get(workspaceId, propertyId, req.auth);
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
      parseBody(PropertyCreateDto.schema, body),
    );
  }

  @Patch(":propertyId")
  update(
    @Param("workspaceId") workspaceId: string,
    @Param("propertyId", ParseUUIDPipe) propertyId: string,
    @Req() req: AuthenticatedRequest,
    @Body() body: unknown,
  ) {
    return this.service.update(
      workspaceId,
      propertyId,
      req.auth,
      parseBody(PropertyUpdateDto.schema, body),
    );
  }

  @Post(":propertyId/archive")
  @HttpCode(HttpStatus.OK)
  archive(
    @Param("workspaceId") workspaceId: string,
    @Param("propertyId", ParseUUIDPipe) propertyId: string,
    @Req() req: AuthenticatedRequest,
    @Body() body: unknown,
  ) {
    return this.service.archiveProperty(
      workspaceId,
      propertyId,
      req.auth,
      parseBody(PropertyArchiveDto.schema, body),
    );
  }

  @Get(":propertyId/parcels")
  listParcels(
    @Param("workspaceId") workspaceId: string,
    @Param("propertyId", ParseUUIDPipe) propertyId: string,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.service.listParcels(workspaceId, propertyId, req.auth);
  }

  @Post(":propertyId/parcels")
  createParcel(
    @Param("workspaceId") workspaceId: string,
    @Param("propertyId", ParseUUIDPipe) propertyId: string,
    @Req() req: AuthenticatedRequest,
    @Body() body: unknown,
  ) {
    return this.service.createParcel(
      workspaceId,
      propertyId,
      req.auth,
      parseBody(ParcelCreateDto.schema, body),
    );
  }

  @Patch(":propertyId/parcels/:parcelId")
  updateParcel(
    @Param("workspaceId") workspaceId: string,
    @Param("propertyId", ParseUUIDPipe) propertyId: string,
    @Param("parcelId", ParseUUIDPipe) parcelId: string,
    @Req() req: AuthenticatedRequest,
    @Body() body: unknown,
  ) {
    return this.service.updateParcel(
      workspaceId,
      propertyId,
      parcelId,
      req.auth,
      parseBody(ParcelUpdateDto.schema, body),
    );
  }

  @Post(":propertyId/parcels/:parcelId/archive")
  @HttpCode(HttpStatus.OK)
  archiveParcel(
    @Param("workspaceId") workspaceId: string,
    @Param("propertyId", ParseUUIDPipe) propertyId: string,
    @Param("parcelId", ParseUUIDPipe) parcelId: string,
    @Req() req: AuthenticatedRequest,
    @Body() body: unknown,
  ) {
    return this.service.archiveParcel(
      workspaceId,
      propertyId,
      parcelId,
      req.auth,
      parseBody(ParcelArchiveDto.schema, body),
    );
  }
}
