import { randomUUID } from "node:crypto";
import { link, mkdir, readFile, rm, stat, unlink, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import type { FileStore, StoredObjectInfo } from "./file-store";
import { parseStorageKey } from "./storage-key";

const isNotFound = (e: unknown) => (e as NodeJS.ErrnoException).code === "ENOENT";

/** Stores objects on the local disk under `<rootDir>/ws/<workspace_id>/<stored_file_id>`. */
export class LocalFileStore implements FileStore {
  private readonly rootDir: string;

  constructor(rootDir: string) {
    this.rootDir = resolve(rootDir);
  }

  /** Only validated `ws/<uuid>/<uuid>` keys map to a path, so a key cannot escape the root folder. */
  private pathFor(key: string): string {
    const { workspaceId, storedFileId } = parseStorageKey(key);
    return join(this.rootDir, "ws", workspaceId, storedFileId);
  }

  async put(key: string, content: Buffer): Promise<void> {
    const target = this.pathFor(key);
    await mkdir(dirname(target), { recursive: true });
    // Write a temporary file, then link it to the final name: readers never see a partial
    // object, and an existing object is never overwritten (link fails with EEXIST).
    const temporary = `${target}.part-${randomUUID()}`;
    try {
      // flush: the bytes are on the disk, not only in memory, before the file is confirmed.
      await writeFile(temporary, content, { flag: "wx", flush: true });
      await link(temporary, target);
    } finally {
      await unlink(temporary).catch(() => undefined);
    }
  }

  async head(key: string): Promise<StoredObjectInfo | null> {
    try {
      const info = await stat(this.pathFor(key));
      return info.isFile() ? { byteSize: info.size } : null;
    } catch (e) {
      if (isNotFound(e)) return null;
      throw e;
    }
  }

  async read(key: string): Promise<Buffer> {
    return readFile(this.pathFor(key));
  }

  async delete(key: string): Promise<void> {
    await rm(this.pathFor(key), { force: true });
  }
}
