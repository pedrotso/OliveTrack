import { Controller, Inject } from "@nestjs/common";
import { DeliveryService } from "./delivery.service";

@Controller("delivery")
export class DeliveryController {
  constructor(@Inject(DeliveryService) readonly service: DeliveryService) {}
}
