import {
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  HttpCode,
  HttpStatus,
  Inject,
  Param,
  Post,
  Put,
  Req,
  UseGuards,
} from "@nestjs/common";
import { AuthGuard } from "../auth/auth.guards";
import {
  acceptInvitationSchema,
  createInvitationSchema,
  updatePropertyGrantsSchema,
} from "../auth/auth.schemas";
import type { AuthenticatedRequest } from "../auth/auth.types";
import { parseBody } from "../auth/auth.validation";
import {
  AccessPolicyGuard,
  RequireWorkspaceOwner,
} from "./access-policy.guard";
import { WorkspaceService } from "./workspace.service";

@Controller("workspace")
export class WorkspaceController {
  constructor(@Inject(WorkspaceService) readonly service: WorkspaceService) {}

  @Post("invitations/accept")
  @HttpCode(HttpStatus.OK)
  acceptInvitation(
    @Body() body: unknown,
    @Headers("authorization") authHeader?: string,
  ) {
    const input = parseBody(acceptInvitationSchema, body);
    return this.service.acceptInvitation(input, authHeader);
  }

  @Post(":workspaceId/invitations")
  @UseGuards(AuthGuard, AccessPolicyGuard)
  @RequireWorkspaceOwner()
  createInvitation(
    @Param("workspaceId") workspaceId: string,
    @Req() req: AuthenticatedRequest,
    @Body() body: unknown,
  ) {
    const validWorkspaceId = this.service.parseUuidParam("workspaceId", workspaceId);
    const input = parseBody(createInvitationSchema, body);
    return this.service.createInvitation(validWorkspaceId, req.auth.user.id, input);
  }

  @Post(":workspaceId/invitations/:invitationId/resend")
  @HttpCode(HttpStatus.OK)
  @UseGuards(AuthGuard, AccessPolicyGuard)
  @RequireWorkspaceOwner()
  resendInvitation(
    @Param("workspaceId") workspaceId: string,
    @Param("invitationId") invitationId: string,
  ) {
    const validWorkspaceId = this.service.parseUuidParam("workspaceId", workspaceId);
    const validInvitationId = this.service.parseUuidParam("invitationId", invitationId);
    return this.service.resendInvitation(validWorkspaceId, validInvitationId);
  }

  @Get(":workspaceId/invitations")
  @UseGuards(AuthGuard, AccessPolicyGuard)
  @RequireWorkspaceOwner()
  listInvitations(@Param("workspaceId") workspaceId: string) {
    const validWorkspaceId = this.service.parseUuidParam("workspaceId", workspaceId);
    return this.service.listInvitations(validWorkspaceId);
  }

  @Delete(":workspaceId/invitations/:invitationId")
  @UseGuards(AuthGuard, AccessPolicyGuard)
  @RequireWorkspaceOwner()
  revokeInvitation(
    @Param("workspaceId") workspaceId: string,
    @Param("invitationId") invitationId: string,
  ) {
    const validWorkspaceId = this.service.parseUuidParam("workspaceId", workspaceId);
    const validInvitationId = this.service.parseUuidParam("invitationId", invitationId);
    return this.service.revokeInvitation(validWorkspaceId, validInvitationId);
  }

  @Get(":workspaceId/memberships")
  @UseGuards(AuthGuard, AccessPolicyGuard)
  @RequireWorkspaceOwner()
  listMemberships(@Param("workspaceId") workspaceId: string) {
    const validWorkspaceId = this.service.parseUuidParam("workspaceId", workspaceId);
    return this.service.listMemberships(validWorkspaceId);
  }

  @Post(":workspaceId/memberships/:membershipId/revoke")
  @HttpCode(HttpStatus.OK)
  @UseGuards(AuthGuard, AccessPolicyGuard)
  @RequireWorkspaceOwner()
  revokeMembership(
    @Param("workspaceId") workspaceId: string,
    @Param("membershipId") membershipId: string,
  ) {
    const validWorkspaceId = this.service.parseUuidParam("workspaceId", workspaceId);
    const validMembershipId = this.service.parseUuidParam("membershipId", membershipId);
    return this.service.revokeMembership(validWorkspaceId, validMembershipId);
  }

  @Put(":workspaceId/memberships/:membershipId/properties/:propertyId/grants")
  @UseGuards(AuthGuard, AccessPolicyGuard)
  @RequireWorkspaceOwner()
  replacePropertyGrants(
    @Param("workspaceId") workspaceId: string,
    @Param("membershipId") membershipId: string,
    @Param("propertyId") propertyId: string,
    @Body() body: unknown,
  ) {
    const validWorkspaceId = this.service.parseUuidParam("workspaceId", workspaceId);
    const validMembershipId = this.service.parseUuidParam("membershipId", membershipId);
    const validPropertyId = this.service.parseUuidParam("propertyId", propertyId);
    const input = parseBody(updatePropertyGrantsSchema, body);
    return this.service.replacePropertyGrants(
      validWorkspaceId,
      validMembershipId,
      validPropertyId,
      input,
    );
  }

  @Delete(":workspaceId/memberships/:membershipId/properties/:propertyId/grants")
  @UseGuards(AuthGuard, AccessPolicyGuard)
  @RequireWorkspaceOwner()
  removePropertyGrants(
    @Param("workspaceId") workspaceId: string,
    @Param("membershipId") membershipId: string,
    @Param("propertyId") propertyId: string,
  ) {
    const validWorkspaceId = this.service.parseUuidParam("workspaceId", workspaceId);
    const validMembershipId = this.service.parseUuidParam("membershipId", membershipId);
    const validPropertyId = this.service.parseUuidParam("propertyId", propertyId);
    return this.service.removePropertyGrants(
      validWorkspaceId,
      validMembershipId,
      validPropertyId,
    );
  }

  @Put(":workspaceId/memberships/:membershipId/workers/:workerId")
  @UseGuards(AuthGuard, AccessPolicyGuard)
  @RequireWorkspaceOwner()
  addWorkerAvailability(
    @Param("workspaceId") workspaceId: string,
    @Param("membershipId") membershipId: string,
    @Param("workerId") workerId: string,
  ) {
    const validWorkspaceId = this.service.parseUuidParam("workspaceId", workspaceId);
    const validMembershipId = this.service.parseUuidParam("membershipId", membershipId);
    const validWorkerId = this.service.parseUuidParam("workerId", workerId);
    return this.service.addWorkerAvailability(
      validWorkspaceId,
      validMembershipId,
      validWorkerId,
    );
  }

  @Delete(":workspaceId/memberships/:membershipId/workers/:workerId")
  @UseGuards(AuthGuard, AccessPolicyGuard)
  @RequireWorkspaceOwner()
  removeWorkerAvailability(
    @Param("workspaceId") workspaceId: string,
    @Param("membershipId") membershipId: string,
    @Param("workerId") workerId: string,
  ) {
    const validWorkspaceId = this.service.parseUuidParam("workspaceId", workspaceId);
    const validMembershipId = this.service.parseUuidParam("membershipId", membershipId);
    const validWorkerId = this.service.parseUuidParam("workerId", workerId);
    return this.service.removeWorkerAvailability(
      validWorkspaceId,
      validMembershipId,
      validWorkerId,
    );
  }
}