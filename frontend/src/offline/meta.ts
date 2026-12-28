import { LocalStoreError } from './types'
import type { LocalDatabase } from './db'
import type { MetaEntry } from './types'

export const META_LAST_ACTIVE = 'lastActiveAt'
export const META_PERSISTENT_STORAGE = 'persistentStorage'

export async function getMeta(database: LocalDatabase, key: string): Promise<MetaEntry['value'] | undefined> {
  const entry = await database.meta.get(key)
  return entry?.value
}

export async function setMeta(database: LocalDatabase, key: string, value: MetaEntry['value']): Promise<void> {
  await database.meta.put({ key, value })
}

export async function touchActive(database: LocalDatabase, now: Date): Promise<void> {
  await setMeta(database, META_LAST_ACTIVE, now.toISOString())
}

export interface StorageStatus {
  persisted: boolean | null
  usageBytes: number | null
  quotaBytes: number | null
}

export async function requestPersistentStorage(database: LocalDatabase): Promise<StorageStatus> {
  const storage = typeof navigator === 'undefined' ? undefined : navigator.storage
  if (!storage) {
    await setMeta(database, META_PERSISTENT_STORAGE, null)
    return { persisted: null, usageBytes: null, quotaBytes: null }
  }
  try {
    const persisted = typeof storage.persist === 'function' ? await storage.persist() : null
    const estimate = typeof storage.estimate === 'function' ? await storage.estimate() : undefined
    await setMeta(database, META_PERSISTENT_STORAGE, persisted)
    return { persisted, usageBytes: estimate?.usage ?? null, quotaBytes: estimate?.quota ?? null }
  } catch (error) {
    throw new LocalStoreError('storage', 'Persistent storage could not be requested', { cause: error })
  }
}

export function toStoreError(error: unknown): Error {
  if (error instanceof LocalStoreError) return error
  if (error instanceof Error && error.name === 'QuotaExceededError') {
    return new LocalStoreError('quota', 'There is not enough space on this device to save this change', { cause: error })
  }
  if (error instanceof Error) return new LocalStoreError('storage', error.message, { cause: error })
  return new LocalStoreError('storage', 'The local store failed', { cause: error })
}
