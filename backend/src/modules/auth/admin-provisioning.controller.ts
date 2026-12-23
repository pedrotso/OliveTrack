import {
  Body,
  Controller,
  HttpCode,
  HttpStatus,
  Post,
  Req,
  UseGuards,
  Inject,
} from "@nestjs/common";
import {
  AuthGuard,
  RequireSystemRole,
  SystemRoleGuard,
} from "./auth.guards";
import { provisionOwnerSchema, resendActivationSchema } from "./auth.schemas";
import { AuthService } from "./auth.service";
import type { AuthenticatedRequest } from "./auth.types";
import { parseBody } from "./auth.validation";

@Controller("admin/provisioning")
@UseGuards(AuthGuard, SystemRoleGuard)
@RequireSystemRole("technical_administrator")
export class AdminProvisioningController {
  constructor(@Inject(AuthService) private readonly authService: AuthService) {}

  @Post("owners")
  provisionOwner(@Req() req: AuthenticatedRequest, @Body() body: unknown) {
    const input = parseBody(provisionOwnerSchema, body);
    return this.authService.provisionOwner(req.auth.user.id, input);
  }

  @Post("owners/resend-activation")
  @HttpCode(HttpStatus.OK)
  resendActivation(@Body() body: unknown) {
    const input = parseBody(resendActivationSchema, body);
    return this.authService.resendOwnerActivation(input);
  }
}