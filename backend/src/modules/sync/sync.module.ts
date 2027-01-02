import { Module } from "@nestjs/common";
import { PrismaModule } from "../../prisma/prisma.module";
import { AuthModule } from "../auth/auth.module";
import { WorkerModule } from "../worker/worker.module";
import { WorkspaceModule } from "../workspace/workspace.module";
import { SyncController } from "./sync.controller";
import { SyncRecoveryController } from "./sync-recovery.controller";
import { SyncRecoveryService } from "./sync-recovery.service";
import { SyncPullService } from "./sync-pull.service";
import { SyncService } from "./sync.service";

@Module({
  imports: [PrismaModule, AuthModule, WorkspaceModule, WorkerModule],
  controllers: [SyncController, SyncRecoveryController],
  providers: [SyncService, SyncPullService, SyncRecoveryService],
})
export class SyncModule {}
