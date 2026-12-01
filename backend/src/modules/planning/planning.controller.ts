import { Controller, Inject } from "@nestjs/common";
import { PlanningService } from "./planning.service";

@Controller("planning")
export class PlanningController {
  constructor(@Inject(PlanningService) readonly service: PlanningService) {}
}
