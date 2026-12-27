import { BadRequestException } from "@nestjs/common";
import type { z } from "zod";

export function parseBody<T>(schema: z.ZodType<T>, rawBody: unknown): T {
  const result = schema.safeParse(rawBody);
  if (!result.success) {
    throw new BadRequestException({
      message: "Validation failed",
      issues: result.error.issues.map((issue) => ({
        path: issue.path.join("."),
        message: issue.message,
      })),
    });
  }
  return result.data;
}