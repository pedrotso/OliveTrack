import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { FileIntakeService, StoredObjectUnavailableError, cleanOriginalFilename } from "./file-intake.service";
import type { FileStore } from "./file-store";
import { FileValidationError } from "./file-validation";
import { InMemoryStoredFileRepository } from "./in-memory-stored-file.repository";
import type { StoredFileRecord, StoredFileRepository } from "./stored-file.repository";

const workspaceId = randomUUID();
const userId = randomUUID();
const pdf = Buffer.from("%PDF-1.7\nsample");

class MemoryStore implements FileStore {
  readonly objects = new Map<string, Buffer>();
  deleted: string[] = [];
  async put(key: string, content: Buffer) {
    this.objects.set(key, content);
  }
  async head(key: string) {
    const content = this.objects.get(key);
    return content ? { byteSize: content.length } : null;
  }
  async read(key: string) {
    return this.objects.get(key)!;
  }
  async delete(key: string) {
    this.deleted.push(key);
    this.objects.delete(key);
  }
}

/** Records every status a stored file goes through. */
class TrackingRepository extends InMemoryStoredFileRepository {
  readonly history: string[] = [];
  override async create(record: StoredFileRecord) {
    this.history.push(record.storageStatus);
    await super.create(record);
  }
  override async updateStatus(...args: Parameters<StoredFileRepository["updateStatus"]>) {
    this.history.push(args[2]);
    await super.updateStatus(...args);
  }
}

describe("FileIntakeService", () => {
  it("records the file as uploading, stores it, then marks it available", async () => {
    const store = new MemoryStore();
    const repository = new TrackingRepository();
    const service = new FileIntakeService(store, repository);

    const stored = await service.accept({ workspaceId, userId, originalFilename: "talao.pdf", content: pdf });

    expect(repository.history).toEqual(["uploading", "available"]);
    expect(stored.storageStatus).toBe("available");
    expect(await repository.findById(workspaceId, stored.id)).toEqual(stored);
    expect(store.objects.get(stored.storageKey)).toEqual(pdf);
  });

  it("creates no record and stores nothing for a rejected file", async () => {
    const store = new MemoryStore();
    const repository = new TrackingRepository();
    const service = new FileIntakeService(store, repository);

    await expect(
      service.accept({ workspaceId, userId, originalFilename: "virus.pdf", content: Buffer.from("MZ") }),
    ).rejects.toBeInstanceOf(FileValidationError);
    expect(repository.history).toEqual([]);
    expect(store.objects.size).toBe(0);
  });

  it("marks the record deletion_pending and removes the object when storing fails", async () => {
    const store = new MemoryStore();
    store.put = async () => {
      throw new Error("disk full");
    };
    const repository = new TrackingRepository();
    const service = new FileIntakeService(store, repository);

    await expect(service.accept({ workspaceId, userId, originalFilename: "a.pdf", content: pdf })).rejects.toThrow(
      "disk full",
    );
    expect(repository.history).toEqual(["uploading", "deletion_pending"]);
    expect(store.deleted).toHaveLength(1);
  });

  it("does not mark an incomplete object as available", async () => {
    const store = new MemoryStore();
    store.head = async () => ({ byteSize: 1 });
    const repository = new TrackingRepository();
    const service = new FileIntakeService(store, repository);

    await expect(
      service.accept({ workspaceId, userId, originalFilename: "a.pdf", content: pdf }),
    ).rejects.toBeInstanceOf(StoredObjectUnavailableError);
    expect(repository.history).toEqual(["uploading", "deletion_pending"]);
  });

  it("stores nothing when the metadata cannot be recorded", async () => {
    const store = new MemoryStore();
    const repository = new TrackingRepository();
    repository.create = async () => {
      throw new Error("database unavailable");
    };
    const service = new FileIntakeService(store, repository);

    await expect(service.accept({ workspaceId, userId, originalFilename: "a.pdf", content: pdf })).rejects.toThrow(
      "database unavailable",
    );
    expect(store.objects.size).toBe(0);
  });
});

describe("cleanOriginalFilename", () => {
  it("keeps only the last path segment and limits the length", () => {
    expect(cleanOriginalFilename("C:\\Users\\x\\talao.pdf")).toBe("talao.pdf");
    expect(cleanOriginalFilename("../../contrato.pdf")).toBe("contrato.pdf");
    expect(cleanOriginalFilename("   ")).toBe("upload");
    expect(cleanOriginalFilename(`${"a".repeat(300)}.pdf`)).toHaveLength(255);
  });
});
