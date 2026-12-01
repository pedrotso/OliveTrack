import { Controller, Inject } from "@nestjs/common";
import { PropertyService } from "./property.service";

@Controller("property")
export class PropertyController {
  constructor(@Inject(PropertyService) readonly service: PropertyService) {}
}
