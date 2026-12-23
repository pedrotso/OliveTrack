import { Module } from "@nestjs/common";
import { PrismaModule } from "../../prisma/prisma.module";
import { AdminProvisioningController } from "./admin-provisioning.controller";
import { AuthController } from "./auth.controller";
import { AuthGuard, SystemRoleGuard } from "./auth.guards";
import { AuthService } from "./auth.service";

@Module({
  imports: [PrismaModule],
  controllers: [AuthController, AdminProvisioningController],
  providers: [AuthService, AuthGuard, SystemRoleGuard],
  exports: [AuthService, AuthGuard, SystemRoleGuard],
})
export class AuthModule {}