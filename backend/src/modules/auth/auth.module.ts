import { Module } from "@nestjs/common";
import { PrismaModule } from "../../prisma/prisma.module";
import { AuthController } from "./auth.controller";
import { AuthGuard, SystemRoleGuard } from "./auth.guards";
import { AuthService } from "./auth.service";

@Module({
  imports: [PrismaModule],
  controllers: [AuthController],
  providers: [AuthService, AuthGuard, SystemRoleGuard],
  exports: [AuthService, AuthGuard, SystemRoleGuard],
})
export class AuthModule {}