import { createHash } from "node:crypto";
import { Inject, Injectable, Logger } from "@nestjs/common";
import { FILE_STORE, type FileStore } from "./file-store";
import { STORED_FILE_REPOSITORY, type StoredFileRecord, type StoredFileRepository } from "./stored-file.repository";

/** The stored object is missing, incomplete or different from the accepted bytes. */
export class StoredObjectUnavailableError extends Error {
  constructor(options?: ErrorOptions) {
    super("The stored object could not be confirmed.", options);
    this.name = "StoredObjectUnavailableError";
  }
}

export function sha256Hex(content: Uint8Array): string {
  return createHash("sha256").update(content).digest("hex");
}

/** Compares stored objects with the digest recorded when the file was accepted (SEC-08). */
@Injectable()
export class FileIntegrityService {
  private readonly logger = new Logger(FileIntegrityService.name);

  constructor(
    @Inject(FILE_STORE) private readonly store: FileStore,
    @Inject(STORED_FILE_REPOSITORY) private readonly repository: StoredFileRepository,
  ) {}

  /** Returns the object's bytes only if they match the recorded size and digest; otherwise null. */
  async readVerified(record: StoredFileRecord): Promise<Buffer | null> {
    const stored = await this.store.head(record.storageKey);
    if (!stored || stored.byteSize !== record.byteSize) return null;
    const content = await this.store.read(record.storageKey);
    return sha256Hex(content) === record.contentHash ? content : null;
  }

  /**
   * Call this before linking a file to a document, ticket or signature. It re-reads the object and
   * throws StoredObjectUnavailableError unless the file belongs to the workspace, is available and
   * is intact, so a missing or corrupted file can never be associated.
   */
  async requireAssociable(workspaceId: string, id: string): Promise<StoredFileRecord> {
    const record = await this.repository.findById(workspaceId, id);
    if (!record || record.storageStatus !== "available") throw new StoredObjectUnavailableError();
    if (!(await this.readVerified(record))) {
      this.reportDamaged(record);
      throw new StoredObjectUnavailableError();
    }
    return record;
  }

  /** Logs the id only: filenames can contain personal data. */
  reportDamaged(record: StoredFileRecord): void {
    this.logger.error(`Stored file ${record.id} is missing or does not match its recorded digest.`);
  }
}
