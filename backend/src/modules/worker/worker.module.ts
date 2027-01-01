import { Module } from "@nestjs/common";
import { PrismaModule } from "../../prisma/prisma.module";
import { AuthModule } from "../auth/auth.module";
import { WorkspaceModule } from "../workspace/workspace.module";
import { WorkerController } from "./worker.controller";
import { WorkerService } from "./worker.service";

@Module({
  imports: [PrismaModule, AuthModule, WorkspaceModule],
  controllers: [WorkerController],
  providers: [WorkerService],
  exports: [WorkerService],
})
export class WorkerModule {}
