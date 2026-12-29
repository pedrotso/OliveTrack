import {
  p5CampaignCloseSchema,
  p5CampaignCreateSchema,
  p5CampaignSchema,
  p5CampaignStartSchema,
  p5CampaignUpdateSchema,
} from "@app/shared";

export class CampaignCreateDto {
  static readonly schema = p5CampaignCreateSchema;
}

export class CampaignUpdateDto {
  static readonly schema = p5CampaignUpdateSchema;
}

export class CampaignStartDto {
  static readonly schema = p5CampaignStartSchema;
}

export class CampaignCloseDto {
  static readonly schema = p5CampaignCloseSchema;
}

export class CampaignResponseDto {
  static readonly schema = p5CampaignSchema;
}
