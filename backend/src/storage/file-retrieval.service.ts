import { Inject, Injectable } from "@nestjs/common";
import { FileIntegrityService } from "./file-integrity.service";
import { STORED_FILE_REPOSITORY, type StoredFileRecord, type StoredFileRepository } from "./stored-file.repository";

export interface RetrievedFile {
  record: StoredFileRecord;
  content: Buffer;
}

@Injectable()
export class FileRetrievalService {
  constructor(
    @Inject(STORED_FILE_REPOSITORY) private readonly repository: StoredFileRepository,
    @Inject(FileIntegrityService) private readonly integrity: FileIntegrityService,
  ) {}

  /**
   * Returns an available file of the given workspace, or null. Files of another workspace,
   * files still uploading or pending deletion, and missing or corrupted objects all look the same: not found.
   */
  async open(workspaceId: string, id: string): Promise<RetrievedFile | null> {
    const record = await this.repository.findById(workspaceId, id);
    if (!record || record.workspaceId !== workspaceId || record.storageStatus !== "available") return null;

    const content = await this.integrity.readVerified(record);
    if (!content) {
      this.integrity.reportDamaged(record);
      return null;
    }
    return { record, content };
  }
}
