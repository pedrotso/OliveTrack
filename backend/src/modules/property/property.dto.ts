import {
  p5ParcelArchiveSchema,
  p5ParcelCreateSchema,
  p5ParcelSchema,
  p5ParcelUpdateSchema,
  p5PropertyArchiveSchema,
  p5PropertyCreateSchema,
  p5PropertySchema,
  p5PropertyUpdateSchema,
} from "@app/shared";

export class PropertyCreateDto {
  static readonly schema = p5PropertyCreateSchema;
}

export class PropertyUpdateDto {
  static readonly schema = p5PropertyUpdateSchema;
}

export class PropertyArchiveDto {
  static readonly schema = p5PropertyArchiveSchema;
}

export class PropertyResponseDto {
  static readonly schema = p5PropertySchema;
}

export class ParcelCreateDto {
  static readonly schema = p5ParcelCreateSchema;
}

export class ParcelUpdateDto {
  static readonly schema = p5ParcelUpdateSchema;
}

export class ParcelArchiveDto {
  static readonly schema = p5ParcelArchiveSchema;
}

export class ParcelResponseDto {
  static readonly schema = p5ParcelSchema;
}
