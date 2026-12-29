const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const KEY = /^ws\/([0-9a-f-]{36})\/([0-9a-f-]{36})$/;

/** True for a lowercase UUID, the only form that storage keys accept. */
export function isStorageUuid(value: string): boolean {
  return UUID.test(value);
}

export interface StorageKeyParts {
  workspaceId: string;
  storedFileId: string;
}

/**
 * Builds the opaque object key `ws/<workspace_id>/<stored_file_id>`.
 * Keys contain only lowercase UUIDs: never filenames, worker names or identifiers.
 */
export function buildStorageKey(workspaceId: string, storedFileId: string): string {
  if (!UUID.test(workspaceId)) throw new Error("Invalid workspace id for a storage key.");
  if (!UUID.test(storedFileId)) throw new Error("Invalid stored file id for a storage key.");
  return `ws/${workspaceId}/${storedFileId}`;
}

/** Parses and validates a storage key. Rejects anything that is not exactly `ws/<uuid>/<uuid>`. */
export function parseStorageKey(key: string): StorageKeyParts {
  const match = KEY.exec(key);
  if (!match || !UUID.test(match[1]) || !UUID.test(match[2])) {
    throw new Error("Invalid storage key.");
  }
  return { workspaceId: match[1], storedFileId: match[2] };
}
