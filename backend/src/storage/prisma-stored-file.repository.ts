import { Inject, Injectable } from "@nestjs/common";
import { Prisma, type StoredFile } from "@prisma/client";
import { PrismaService } from "../prisma/prisma.service";
import type { AcceptedMediaType } from "./file-validation";
import {
  DuplicateStoredFileError,
  type StoredFileRecord,
  type StoredFileRepository,
} from "./stored-file.repository";

const toRecord = (row: StoredFile): StoredFileRecord => ({
  id: row.id,
  workspaceId: row.workspaceId,
  createdByUserId: row.createdByUserId,
  storageKey: row.storageKey,
  originalFilename: row.originalFilename,
  // The stored_file_media_type_ck constraint allows only these types.
  mediaType: row.mediaType as AcceptedMediaType,
  byteSize: row.byteSize,
  contentHash: row.contentHash,
  storageStatus: row.availableAt ? "available" : "uploading",
});

/** Keeps StoredFile metadata in the `stored_file` table. */
@Injectable()
export class PrismaStoredFileRepository implements StoredFileRepository {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  async create({ storageStatus, ...data }: StoredFileRecord): Promise<void> {
    try {
      await this.prisma.storedFile.create({
        data: { ...data, availableAt: storageStatus === "available" ? new Date() : null },
      });
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") {
        throw new DuplicateStoredFileError();
      }
      throw e;
    }
  }

  async findById(workspaceId: string, id: string): Promise<StoredFileRecord | null> {
    const row = await this.prisma.storedFile.findUnique({
      where: { workspaceId_id: { workspaceId, id } },
    });
    return row && toRecord(row);
  }

  async markAvailable(workspaceId: string, id: string): Promise<void> {
    // Two retries can finish together: only the first one sets the date.
    const { count } = await this.prisma.storedFile.updateMany({
      where: { workspaceId, id, availableAt: null },
      data: { availableAt: new Date(), revision: { increment: 1 } },
    });
    if (count === 0 && !(await this.findById(workspaceId, id))) {
      throw new Error(`Stored file ${id} not found.`);
    }
  }
}
