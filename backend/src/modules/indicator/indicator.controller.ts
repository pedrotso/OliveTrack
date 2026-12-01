import { Controller, Inject } from "@nestjs/common";
import { IndicatorService } from "./indicator.service";

@Controller("indicator")
export class IndicatorController {
  constructor(@Inject(IndicatorService) readonly service: IndicatorService) {}
}
