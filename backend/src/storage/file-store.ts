export interface StoredObjectInfo {
  byteSize: number;
}

/**
 * Private object storage behind the API. Implementations: local disk (development and tests)
 * and, once hosting is chosen under Q-ARCH-02, an S3-compatible store.
 * Objects are immutable: `put` never overwrites an existing key.
 */
export interface FileStore {
  /** Stores the content under a new key. Fails if the key already exists. */
  put(key: string, content: Buffer): Promise<void>;
  /** Returns the stored object's size, or null if it does not exist. */
  head(key: string): Promise<StoredObjectInfo | null>;
  read(key: string): Promise<Buffer>;
  /** Removes the object. Deleting a missing key is not an error, so cleanup can be retried. */
  delete(key: string): Promise<void>;
}

export const FILE_STORE = Symbol("FILE_STORE");
