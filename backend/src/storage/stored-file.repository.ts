import type { AcceptedMediaType } from "./file-validation";

/** Technical upload state (data dictionary 1.30). Not a document approval stage. */
export type StorageStatus = "uploading" | "available" | "deletion_pending";

/** Metadata kept in the `stored_file` table. Field meanings follow data dictionary 1.30. */
export interface StoredFileRecord {
  id: string;
  workspaceId: string;
  /** Account that supplied the file. */
  createdByUserId: string;
  storageKey: string;
  originalFilename: string;
  mediaType: AcceptedMediaType;
  byteSize: number;
  /** SHA-256 of the stored bytes, lowercase hex (SEC-08). */
  contentHash: string;
  storageStatus: StorageStatus;
}

/**
 * Persistence contract for StoredFile metadata. The Prisma implementation is added once the
 * `stored_file` table exists in the schema (P3.2). Every lookup is scoped to one workspace.
 */
export interface StoredFileRepository {
  create(record: StoredFileRecord): Promise<void>;
  findById(workspaceId: string, id: string): Promise<StoredFileRecord | null>;
  updateStatus(workspaceId: string, id: string, status: StorageStatus): Promise<void>;
}

export const STORED_FILE_REPOSITORY = Symbol("STORED_FILE_REPOSITORY");
