import type { AcceptedMediaType } from "./file-validation";

/** Technical upload state: `available` when `stored_file.available_at` is set. Not an approval stage. */
export type StorageStatus = "uploading" | "available";

/** Metadata kept in the `stored_file` table. Field meanings follow data dictionary 1.30. */
export interface StoredFileRecord {
  id: string;
  workspaceId: string;
  /** Account that supplied the file. */
  createdByUserId: string | null;
  storageKey: string;
  originalFilename: string;
  mediaType: AcceptedMediaType;
  byteSize: number;
  /** SHA-256 of the stored bytes, lowercase hex (SEC-08). Without it the file cannot be verified or served. */
  contentHash: string | null;
  storageStatus: StorageStatus;
}

export class DuplicateStoredFileError extends Error {
  constructor() {
    super("A stored file with this id already exists.");
    this.name = "DuplicateStoredFileError";
  }
}

/**
 * Persistence contract for StoredFile metadata. Every lookup is scoped to one workspace.
 */
export interface StoredFileRepository {
  /** Throws DuplicateStoredFileError if the id or storage key already exists, in any workspace. */
  create(record: StoredFileRecord): Promise<void>;
  findById(workspaceId: string, id: string): Promise<StoredFileRecord | null>;
  /** Has no effect on a file that is already available. */
  markAvailable(workspaceId: string, id: string): Promise<void>;
}

export const STORED_FILE_REPOSITORY = Symbol("STORED_FILE_REPOSITORY");
