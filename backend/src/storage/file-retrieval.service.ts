import { Inject, Injectable } from "@nestjs/common";
import { FILE_STORE, type FileStore } from "./file-store";
import { STORED_FILE_REPOSITORY, type StoredFileRecord, type StoredFileRepository } from "./stored-file.repository";

export interface RetrievedFile {
  record: StoredFileRecord;
  content: Buffer;
}

@Injectable()
export class FileRetrievalService {
  constructor(
    @Inject(FILE_STORE) private readonly store: FileStore,
    @Inject(STORED_FILE_REPOSITORY) private readonly repository: StoredFileRepository,
  ) {}

  /**
   * Returns an available file of the given workspace, or null. Files of another workspace,
   * files still uploading or pending deletion, and missing objects all look the same: not found.
   */
  async open(workspaceId: string, id: string): Promise<RetrievedFile | null> {
    const record = await this.repository.findById(workspaceId, id);
    if (!record || record.workspaceId !== workspaceId || record.storageStatus !== "available") return null;

    const stored = await this.store.head(record.storageKey);
    if (!stored) return null;

    return { record, content: await this.store.read(record.storageKey) };
  }
}
