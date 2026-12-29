import {
  p5WorkerArchiveSchema,
  p5WorkerCreateSchema,
  p5WorkerSchema,
  p5WorkerUpdateSchema,
} from "@app/shared";

export class WorkerCreateDto {
  static readonly schema = p5WorkerCreateSchema;
}

export class WorkerUpdateDto {
  static readonly schema = p5WorkerUpdateSchema;
}

export class WorkerArchiveDto {
  static readonly schema = p5WorkerArchiveSchema;
}

export class WorkerResponseDto {
  static readonly schema = p5WorkerSchema;
}
