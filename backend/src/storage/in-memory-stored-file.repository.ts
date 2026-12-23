import {
  DuplicateStoredFileError,
  type StorageStatus,
  type StoredFileRecord,
  type StoredFileRepository,
} from "./stored-file.repository";

/** Repository kept in memory, for tests. Data is lost when the process stops. */
export class InMemoryStoredFileRepository implements StoredFileRepository {
  private readonly records = new Map<string, StoredFileRecord>();

  async create(record: StoredFileRecord): Promise<void> {
    if (this.records.has(record.id)) throw new DuplicateStoredFileError();
    if ([...this.records.values()].some((r) => r.storageKey === record.storageKey)) {
      throw new DuplicateStoredFileError();
    }
    this.records.set(record.id, { ...record });
  }

  async findById(workspaceId: string, id: string): Promise<StoredFileRecord | null> {
    const record = this.records.get(id);
    return record && record.workspaceId === workspaceId ? { ...record } : null;
  }

  async updateStatus(workspaceId: string, id: string, status: StorageStatus): Promise<void> {
    const record = this.records.get(id);
    if (!record || record.workspaceId !== workspaceId) throw new Error(`Stored file ${id} not found.`);
    record.storageStatus = status;
  }
}
