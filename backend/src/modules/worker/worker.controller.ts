import { Controller, Inject } from "@nestjs/common";
import { WorkerService } from "./worker.service";

@Controller("worker")
export class WorkerController {
  constructor(@Inject(WorkerService) readonly service: WorkerService) {}
}
