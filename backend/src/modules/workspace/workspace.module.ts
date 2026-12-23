import { Module } from "@nestjs/common";
import { PrismaModule } from "../../prisma/prisma.module";
import { AuthModule } from "../auth/auth.module";
import { AccessPolicyGuard } from "./access-policy.guard";
import { WorkspaceController } from "./workspace.controller";
import { WorkspaceService } from "./workspace.service";

@Module({
  imports: [PrismaModule, AuthModule],
  controllers: [WorkspaceController],
  providers: [WorkspaceService, AccessPolicyGuard],
  exports: [WorkspaceService, AccessPolicyGuard],
})
export class WorkspaceModule {}