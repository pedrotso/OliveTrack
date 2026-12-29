import { BadRequestException } from "@nestjs/common";
import { parseWithSchema } from "@app/shared";
import type { z } from "zod";

export function parseBody<T>(schema: z.ZodType<T>, rawBody: unknown): T {
  const result = parseWithSchema(schema, rawBody, "Validation failed");
  if (!result.ok) {
    throw new BadRequestException(result.error);
  }
  return result.data;
}
