import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Inject,
  Patch,
  Post,
  Req,
  UseGuards,
} from "@nestjs/common";
import { z } from "zod";
import { AuthGuard } from "./auth.guards";
import {
  loginSchema,
  passwordResetConfirmSchema,
  passwordResetRequestSchema,
  registerOwnerSchema,
  resendVerificationSchema,
  updatePasswordSchema,
  verifyEmailSchema,
} from "./auth.schemas";
import { AuthService } from "./auth.service";
import type { AuthenticatedRequest } from "./auth.types";
import { parseBody } from "./auth.validation";

const revalidateSchema = z.object({
  clientTime: z.string().trim().min(1).max(64).optional(),
});

type LoginRequest = {
  ip?: string;
  socket?: { remoteAddress?: string };
};

@Controller("auth")
export class AuthController {
  constructor(@Inject(AuthService) readonly service: AuthService) {}

  @Post("register")
  registerOwner(@Body() body: unknown) {
    const input = parseBody(registerOwnerSchema, body);
    return this.service.registerOwner(input);
  }

  @Post("verify-email/resend")
  @HttpCode(HttpStatus.OK)
  resendVerification(@Body() body: unknown) {
    const input = parseBody(resendVerificationSchema, body);
    return this.service.resendVerification(input);
  }

  @Post("verify-email")
  @HttpCode(HttpStatus.OK)
  verifyEmail(@Body() body: unknown) {
    const input = parseBody(verifyEmailSchema, body);
    return this.service.verifyEmail(input);
  }

  @Post("login")
  @HttpCode(HttpStatus.OK)
  login(@Body() body: unknown, @Req() req: LoginRequest) {
    const input = parseBody(loginSchema, body);
    return this.service.login(input, req.ip ?? req.socket?.remoteAddress);
  }

  @Post("logout")
  @HttpCode(HttpStatus.OK)
  @UseGuards(AuthGuard)
  logout(@Req() req: AuthenticatedRequest) {
    return this.service.logout(req.auth.session.id);
  }

  @Get("me")
  @UseGuards(AuthGuard)
  me(@Req() req: AuthenticatedRequest) {
    return this.service.getCurrentContext(req.auth);
  }

  @Post("revalidate")
  @HttpCode(HttpStatus.OK)
  @UseGuards(AuthGuard)
  revalidate(@Req() req: AuthenticatedRequest, @Body() body: unknown) {
    const input = parseBody(revalidateSchema, body ?? {});
    return this.service.revalidateSession(req.auth, input.clientTime);
  }

  @Post("password-reset/request")
  @HttpCode(HttpStatus.OK)
  requestPasswordReset(@Body() body: unknown) {
    const input = parseBody(passwordResetRequestSchema, body);
    return this.service.requestPasswordReset(input);
  }

  @Post("password-reset/confirm")
  @HttpCode(HttpStatus.OK)
  confirmPasswordReset(@Body() body: unknown) {
    const input = parseBody(passwordResetConfirmSchema, body);
    return this.service.confirmPasswordReset(input);
  }

  @Patch("password")
  @UseGuards(AuthGuard)
  updatePassword(@Req() req: AuthenticatedRequest, @Body() body: unknown) {
    const input = parseBody(updatePasswordSchema, body);
    return this.service.updatePassword(req.auth, input);
  }
}