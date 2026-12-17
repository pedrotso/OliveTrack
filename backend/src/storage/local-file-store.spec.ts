import { randomUUID } from "node:crypto";
import { mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { LocalFileStore } from "./local-file-store";
import { buildStorageKey, parseStorageKey } from "./storage-key";

let root: string;
let store: LocalFileStore;
const workspaceId = randomUUID();

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), "olivetrack-store-"));
  store = new LocalFileStore(root);
});

afterEach(async () => {
  await rm(root, { recursive: true, force: true });
});

describe("storage keys", () => {
  it("builds opaque keys from UUIDs only", () => {
    const fileId = randomUUID();
    expect(buildStorageKey(workspaceId, fileId)).toBe(`ws/${workspaceId}/${fileId}`);
    expect(parseStorageKey(`ws/${workspaceId}/${fileId}`)).toEqual({ workspaceId, storedFileId: fileId });
  });

  it("rejects names, traversal and malformed keys", () => {
    expect(() => buildStorageKey(workspaceId, "contrato-ana.pdf")).toThrow();
    expect(() => buildStorageKey("../other", randomUUID())).toThrow();
    for (const key of [
      `ws/${workspaceId}/../../etc/passwd`,
      `/ws/${workspaceId}/${randomUUID()}`,
      `ws\\${workspaceId}\\${randomUUID()}`,
      `ws/${workspaceId.toUpperCase()}/${randomUUID()}`,
      "",
    ]) {
      expect(() => parseStorageKey(key)).toThrow();
    }
  });
});

describe("LocalFileStore", () => {
  it("stores, reads, reports and deletes an object", async () => {
    const key = buildStorageKey(workspaceId, randomUUID());
    const content = Buffer.from("%PDF-1.7 sample");

    await store.put(key, content);
    expect(await store.head(key)).toEqual({ byteSize: content.length });
    expect(await store.read(key)).toEqual(content);

    await store.delete(key);
    expect(await store.head(key)).toBeNull();
  });

  it("keeps objects under ws/<workspace_id>/<stored_file_id> and leaves no temporary files", async () => {
    const fileId = randomUUID();
    await store.put(buildStorageKey(workspaceId, fileId), Buffer.from("x"));
    expect(await readdir(join(root, "ws", workspaceId))).toEqual([fileId]);
  });

  it("never overwrites an existing object", async () => {
    const key = buildStorageKey(workspaceId, randomUUID());
    await store.put(key, Buffer.from("original"));
    await expect(store.put(key, Buffer.from("replacement"))).rejects.toThrow();
    expect((await store.read(key)).toString()).toBe("original");
  });

  it("treats deleting a missing object as done, so cleanup can be retried", async () => {
    await expect(store.delete(buildStorageKey(workspaceId, randomUUID()))).resolves.toBeUndefined();
  });

  it("refuses keys that could escape the storage folder", async () => {
    await expect(store.put("ws/../../outside", Buffer.from("x"))).rejects.toThrow("Invalid storage key.");
    await expect(store.head("../secret")).rejects.toThrow("Invalid storage key.");
  });
});
