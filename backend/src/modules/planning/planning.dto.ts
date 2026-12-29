import {
  p5WorkPlanQuerySchema,
  p5WorkPlanSaveSchema,
} from "@app/shared";

export class WorkPlanQueryDto {
  static readonly schema = p5WorkPlanQuerySchema;
}

export class WorkPlanSaveDto {
  static readonly schema = p5WorkPlanSaveSchema;
}
