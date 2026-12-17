import { createHash, randomUUID } from "node:crypto";
import { Inject, Injectable } from "@nestjs/common";
import { FILE_STORE, type FileStore } from "./file-store";
import { validateUpload } from "./file-validation";
import { STORED_FILE_REPOSITORY, type StoredFileRecord, type StoredFileRepository } from "./stored-file.repository";
import { buildStorageKey } from "./storage-key";

const MAX_FILENAME_LENGTH = 255;

export interface FileIntakeInput {
  workspaceId: string;
  /** Account supplying the file; recorded as created_by_user_id. */
  userId: string;
  originalFilename: string;
  content: Buffer;
}

export class StoredObjectUnavailableError extends Error {
  constructor() {
    super("The stored object could not be confirmed.");
    this.name = "StoredObjectUnavailableError";
  }
}

/** Keeps only the last path segment and trims it. The name is display metadata, never access authority. */
export function cleanOriginalFilename(name: string): string {
  const base = name.split(/[\\/]/).pop()?.trim() ?? "";
  return (base || "upload").slice(0, MAX_FILENAME_LENGTH);
}

@Injectable()
export class FileIntakeService {
  constructor(
    @Inject(FILE_STORE) private readonly store: FileStore,
    @Inject(STORED_FILE_REPOSITORY) private readonly repository: StoredFileRepository,
  ) {}

  /**
   * Validates the file on the server, records its metadata as `uploading`, stores the object under
   * a new opaque key and marks the record `available` only after the complete object is confirmed.
   * If storing fails, the record becomes `deletion_pending` and the partial object is removed.
   */
  async accept(input: FileIntakeInput): Promise<StoredFileRecord> {
    const mediaType = validateUpload(input.content);
    const id = randomUUID();
    const record: StoredFileRecord = {
      id,
      workspaceId: input.workspaceId,
      createdByUserId: input.userId,
      storageKey: buildStorageKey(input.workspaceId, id),
      originalFilename: cleanOriginalFilename(input.originalFilename),
      mediaType,
      byteSize: input.content.length,
      contentHash: createHash("sha256").update(input.content).digest("hex"),
      storageStatus: "uploading",
    };

    await this.repository.create(record);

    try {
      await this.store.put(record.storageKey, input.content);
      const stored = await this.store.head(record.storageKey);
      if (!stored || stored.byteSize !== record.byteSize) throw new StoredObjectUnavailableError();
    } catch (e) {
      await this.store.delete(record.storageKey).catch(() => undefined);
      await this.repository
        .updateStatus(record.workspaceId, record.id, "deletion_pending")
        .catch(() => undefined);
      throw e;
    }

    await this.repository.updateStatus(record.workspaceId, record.id, "available");
    return { ...record, storageStatus: "available" };
  }
}
