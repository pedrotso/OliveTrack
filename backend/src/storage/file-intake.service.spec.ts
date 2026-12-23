import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { FileIntakeService, UploadConflictError, cleanOriginalFilename } from "./file-intake.service";
import { FileIntegrityService, StoredObjectUnavailableError } from "./file-integrity.service";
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

const createService = (store: FileStore, repository: StoredFileRepository) =>
  new FileIntakeService(store, repository, new FileIntegrityService(store, repository));

describe("FileIntakeService", () => {
  it("records the file as uploading, stores it, then marks it available", async () => {
    const store = new MemoryStore();
    const repository = new TrackingRepository();
    const service = createService(store, repository);

    const stored = await service.accept({ workspaceId, userId, originalFilename: "talao.pdf", content: pdf });

    expect(repository.history).toEqual(["uploading", "available"]);
    expect(stored.storageStatus).toBe("available");
    expect(await repository.findById(workspaceId, stored.id)).toEqual(stored);
    expect(store.objects.get(stored.storageKey)).toEqual(pdf);
  });

  it("creates no record and stores nothing for a rejected file", async () => {
    const store = new MemoryStore();
    const repository = new TrackingRepository();
    const service = createService(store, repository);

    await expect(
      service.accept({ workspaceId, userId, originalFilename: "virus.pdf", content: Buffer.from("MZ") }),
    ).rejects.toBeInstanceOf(FileValidationError);
    expect(repository.history).toEqual([]);
    expect(store.objects.size).toBe(0);
  });

  it("keeps a failed upload as uploading and finishes it when the same upload is repeated", async () => {
    const store = new MemoryStore();
    const put = store.put.bind(store);
    store.put = async () => {
      throw new Error("disk full");
    };
    const repository = new TrackingRepository();
    const service = createService(store, repository);
    const input = { workspaceId, userId, originalFilename: "a.pdf", content: pdf, uploadId: randomUUID() };

    await expect(service.accept(input)).rejects.toBeInstanceOf(StoredObjectUnavailableError);
    expect(repository.history).toEqual(["uploading"]);

    store.put = put;
    const stored = await service.accept(input);
    expect(stored.id).toBe(input.uploadId);
    expect(repository.history).toEqual(["uploading", "available"]);
    expect(store.objects.size).toBe(1);
  });

  it("never marks a corrupted or incomplete object as available, and replaces it on retry", async () => {
    for (const damaged of [Buffer.from("%PDF-1.7\nsamplE"), pdf.subarray(0, 5)]) {
      const store = new MemoryStore();
      const put = store.put.bind(store);
      store.put = (key) => put(key, damaged);
      const repository = new TrackingRepository();
      const service = createService(store, repository);
      const input = { workspaceId, userId, originalFilename: "a.pdf", content: pdf, uploadId: randomUUID() };

      await expect(service.accept(input)).rejects.toBeInstanceOf(StoredObjectUnavailableError);
      expect(repository.history).toEqual(["uploading"]);
      expect(store.objects.size).toBe(0);

      store.put = put;
      const stored = await service.accept(input);
      expect(store.objects.get(stored.storageKey)).toEqual(pdf);
    }
  });

  it("resumes without storing again when only the status update had failed", async () => {
    const store = new MemoryStore();
    const repository = new TrackingRepository();
    const updateStatus = repository.updateStatus.bind(repository);
    repository.updateStatus = async () => {
      throw new Error("database unavailable");
    };
    const service = createService(store, repository);
    const input = { workspaceId, userId, originalFilename: "a.pdf", content: pdf, uploadId: randomUUID() };
    await expect(service.accept(input)).rejects.toThrow("database unavailable");

    repository.updateStatus = updateStatus;
    store.put = async () => {
      throw new Error("must not store twice");
    };
    expect((await service.accept(input)).storageStatus).toBe("available");
  });

  it("accepts the upload when a simultaneous retry stored the same object first", async () => {
    const store = new MemoryStore();
    const put = store.put.bind(store);
    store.put = async (key, content) => {
      await put(key, content);
      throw new Error("EEXIST");
    };
    const service = createService(store, new TrackingRepository());
    const stored = await service.accept({ workspaceId, userId, originalFilename: "a.pdf", content: pdf });
    expect(stored.storageStatus).toBe("available");
    expect(store.objects.size).toBe(1);
  });

  it("refuses a repeated upload id with other content, another account or pending deletion", async () => {
    const repository = new TrackingRepository();
    const service = createService(new MemoryStore(), repository);
    const input = { workspaceId, userId, originalFilename: "a.pdf", content: pdf, uploadId: randomUUID() };
    await service.accept(input);

    await expect(service.accept({ ...input, content: Buffer.from("%PDF-other") })).rejects.toBeInstanceOf(
      UploadConflictError,
    );
    await expect(service.accept({ ...input, userId: randomUUID() })).rejects.toBeInstanceOf(UploadConflictError);
    await repository.updateStatus(workspaceId, input.uploadId, "deletion_pending");
    await expect(service.accept(input)).rejects.toBeInstanceOf(UploadConflictError);
  });

  it("does not confirm a repeated upload whose stored object was damaged later", async () => {
    const store = new MemoryStore();
    const service = createService(store, new TrackingRepository());
    const input = { workspaceId, userId, originalFilename: "a.pdf", content: pdf, uploadId: randomUUID() };
    const stored = await service.accept(input);
    store.objects.set(stored.storageKey, Buffer.from("%PDF-1.7\nsamplE"));
    await expect(service.accept(input)).rejects.toBeInstanceOf(StoredObjectUnavailableError);
  });

  it("stores nothing when the metadata cannot be recorded", async () => {
    const store = new MemoryStore();
    const repository = new TrackingRepository();
    repository.create = async () => {
      throw new Error("database unavailable");
    };
    const service = createService(store, repository);

    await expect(service.accept({ workspaceId, userId, originalFilename: "a.pdf", content: pdf })).rejects.toThrow(
      "database unavailable",
    );
    expect(store.objects.size).toBe(0);
  });
});

describe("FileIntegrityService.requireAssociable", () => {
  const setup = async () => {
    const store = new MemoryStore();
    const repository = new TrackingRepository();
    const integrity = new FileIntegrityService(store, repository);
    const stored = await new FileIntakeService(store, repository, integrity).accept({
      workspaceId,
      userId,
      originalFilename: "contrato.pdf",
      content: pdf,
    });
    return { store, repository, integrity, stored };
  };

  it("returns an available and intact file", async () => {
    const { integrity, stored } = await setup();
    expect(await integrity.requireAssociable(workspaceId, stored.id)).toEqual(stored);
  });

  it("refuses a corrupted object of the same size, and a missing object", async () => {
    const { store, integrity, stored } = await setup();
    store.objects.set(stored.storageKey, Buffer.from("%PDF-1.7\nsamplE"));
    await expect(integrity.requireAssociable(workspaceId, stored.id)).rejects.toBeInstanceOf(
      StoredObjectUnavailableError,
    );
    store.objects.clear();
    await expect(integrity.requireAssociable(workspaceId, stored.id)).rejects.toBeInstanceOf(
      StoredObjectUnavailableError,
    );
  });

  it("refuses another workspace's file and a file that is not available", async () => {
    const { repository, integrity, stored } = await setup();
    await expect(integrity.requireAssociable(randomUUID(), stored.id)).rejects.toBeInstanceOf(
      StoredObjectUnavailableError,
    );
    await repository.updateStatus(workspaceId, stored.id, "uploading");
    await expect(integrity.requireAssociable(workspaceId, stored.id)).rejects.toBeInstanceOf(
      StoredObjectUnavailableError,
    );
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
