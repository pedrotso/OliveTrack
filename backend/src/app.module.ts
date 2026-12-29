import { Module } from "@nestjs/common";
import { ConfigModule } from "@nestjs/config";
import { PrismaModule } from "./prisma/prisma.module";
import { MailModule } from "./mail/mail.module";
import { HealthModule } from "./health/health.module";
import { StorageModule } from "./storage/storage.module";
import { AuthModule } from "./modules/auth/auth.module";
import { WorkspaceModule } from "./modules/workspace/workspace.module";
import { PropertyModule } from "./modules/property/property.module";
import { CampaignModule } from "./modules/campaign/campaign.module";
import { WorkerModule } from "./modules/worker/worker.module";
import { PlanningModule } from "./modules/planning/planning.module";
import { AttendanceModule } from "./modules/attendance/attendance.module";
import { DeliveryModule } from "./modules/delivery/delivery.module";
import { DocumentModule } from "./modules/document/document.module";
import { IndicatorModule } from "./modules/indicator/indicator.module";
import { SyncModule } from "./modules/sync/sync.module";

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    PrismaModule,
    MailModule,
    HealthModule,
    StorageModule,
    AuthModule,
    WorkspaceModule,
    PropertyModule,
    CampaignModule,
    WorkerModule,
    PlanningModule,
    AttendanceModule,
    DeliveryModule,
    DocumentModule,
    IndicatorModule,
    SyncModule,
  ],
})
export class AppModule {}
