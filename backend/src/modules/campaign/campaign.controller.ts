import { Controller, Inject } from "@nestjs/common";
import { CampaignService } from "./campaign.service";

@Controller("campaign")
export class CampaignController {
  constructor(@Inject(CampaignService) readonly service: CampaignService) {}
}
