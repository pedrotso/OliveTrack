import type { Type } from "@nestjs/common";
import { Test, type TestingModule } from "@nestjs/testing";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { AppModule } from "../app.module";
import { AuthController } from "./auth/auth.controller";
import { AuthModule } from "./auth/auth.module";
import { AuthService } from "./auth/auth.service";
import { WorkspaceController } from "./workspace/workspace.controller";
import { WorkspaceModule } from "./workspace/workspace.module";
import { WorkspaceService } from "./workspace/workspace.service";
import { PropertyController } from "./property/property.controller";
import { PropertyModule } from "./property/property.module";
import { PropertyService } from "./property/property.service";
import { CampaignController } from "./campaign/campaign.controller";
import { CampaignModule } from "./campaign/campaign.module";
import { CampaignService } from "./campaign/campaign.service";
import { WorkerController } from "./worker/worker.controller";
import { WorkerModule } from "./worker/worker.module";
import { WorkerService } from "./worker/worker.service";
import { PlanningController } from "./planning/planning.controller";
import { PlanningModule } from "./planning/planning.module";
import { PlanningService } from "./planning/planning.service";
import { AttendanceController } from "./attendance/attendance.controller";
import { AttendanceModule } from "./attendance/attendance.module";
import { AttendanceService } from "./attendance/attendance.service";
import { DeliveryController } from "./delivery/delivery.controller";
import { DeliveryModule } from "./delivery/delivery.module";
import { DeliveryService } from "./delivery/delivery.service";
import { DocumentController } from "./document/document.controller";
import { DocumentModule } from "./document/document.module";
import { DocumentService } from "./document/document.service";
import { IndicatorController } from "./indicator/indicator.controller";
import { IndicatorModule } from "./indicator/indicator.module";
import { IndicatorService } from "./indicator/indicator.service";
import { SyncController } from "./sync/sync.controller";
import { SyncModule } from "./sync/sync.module";
import { SyncService } from "./sync/sync.service";

interface DomainModule {
  name: string;
  module: Type<unknown>;
  controller: Type<{ readonly service: object }>;
  service: Type<object>;
}

const domains: DomainModule[] = [
  { name: "auth", module: AuthModule, controller: AuthController, service: AuthService },
  { name: "workspace", module: WorkspaceModule, controller: WorkspaceController, service: WorkspaceService },
  { name: "property", module: PropertyModule, controller: PropertyController, service: PropertyService },
  { name: "campaign", module: CampaignModule, controller: CampaignController, service: CampaignService },
  { name: "worker", module: WorkerModule, controller: WorkerController, service: WorkerService },
  { name: "planning", module: PlanningModule, controller: PlanningController, service: PlanningService },
  { name: "attendance", module: AttendanceModule, controller: AttendanceController, service: AttendanceService },
  { name: "delivery", module: DeliveryModule, controller: DeliveryController, service: DeliveryService },
  { name: "document", module: DocumentModule, controller: DocumentController, service: DocumentService },
  { name: "indicator", module: IndicatorModule, controller: IndicatorController, service: IndicatorService },
  { name: "sync", module: SyncModule, controller: SyncController, service: SyncService },
];

let app: TestingModule;

beforeAll(async () => {
  app = await Test.createTestingModule({ imports: [AppModule] }).compile();
});

afterAll(async () => {
  await app?.close();
});

describe.each(domains)("$name module", (domain) => {
  it("wires its controller to its own service in the application", () => {
    const module = app.select(domain.module);
    const controller = module.get(domain.controller, { strict: true });
    const service = module.get(domain.service, { strict: true });

    expect(service).toBeInstanceOf(domain.service);
    expect(controller.service).toBe(service);
  });
});
