import { Controller, Inject } from "@nestjs/common";
import { SyncService } from "./sync.service";

@Controller("sync")
export class SyncController {
  constructor(@Inject(SyncService) readonly service: SyncService) {}
}
