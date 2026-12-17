import { ServiceUnavailableException } from "@nestjs/common";
import type { StoredFileRepository } from "./stored-file.repository";

/**
 * Placeholder used by the application until the `stored_file` table and its Prisma repository
 * exist. File metadata cannot be kept, so every operation answers 503 instead of storing files
 * without their record.
 */
export class UnconfiguredStoredFileRepository implements StoredFileRepository {
  private fail(): never {
    throw new ServiceUnavailableException("File metadata storage is not configured yet.");
  }

  async create(): Promise<void> {
    this.fail();
  }

  async findById(): Promise<null> {
    this.fail();
  }

  async updateStatus(): Promise<void> {
    this.fail();
  }
}
