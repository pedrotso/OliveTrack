import type { ID } from '../mocks/types'
import type { LocalDatabase } from './db'
import { toStoreError } from './meta'
import { hasSyncMeta, LocalStoreError, type FileReadiness } from './types'

export async function prepareFile(database: LocalDatabase, id: ID, sizeBytes: number, fetchContent: () => Promise<Blob>, now: () => Date = () => new Date()): Promise<FileReadiness> {
  const preparing: FileReadiness = { id, state: 'preparing', sizeBytes, updatedAt: now().toISOString() }
  try {
    await database.fileReadiness.put(preparing)
  } catch (error) {
    throw toStoreError(error)
  }

  let blob: Blob
  try {
    blob = await fetchContent()
  } catch {
    const failed: FileReadiness = { ...preparing, state: 'failed', updatedAt: now().toISOString() }
    await database.fileReadiness.put(failed)
    return failed
  }

  try {
    const ready: FileReadiness = { id, state: 'ready', sizeBytes: blob.size, updatedAt: now().toISOString() }
    await database.transaction('rw', database.fileContent, database.fileReadiness, async () => {
      await database.fileContent.put({ id, blob })
      await database.fileReadiness.put(ready)
    })
    return ready
  } catch (error) {
    const failed: FileReadiness = { ...preparing, state: 'failed', updatedAt: now().toISOString() }
    await database.fileReadiness.put(failed).catch(() => undefined)
    throw toStoreError(error)
  }
}

export async function isFileReady(database: LocalDatabase, id: ID): Promise<boolean> {
  const readiness = await database.fileReadiness.get(id)
  if (readiness?.state !== 'ready') return false
  return (await database.fileContent.get(id)) !== undefined
}

export async function readFile(database: LocalDatabase, id: ID): Promise<Blob | undefined> {
  if (!(await isFileReady(database, id))) return undefined
  return (await database.fileContent.get(id))?.blob
}

export async function markFileUploaded(database: LocalDatabase, id: ID): Promise<void> {
  try {
    await database.transaction('rw', database.records, async () => {
      const row = await database.records.get(['files', id])
      if (!row || hasSyncMeta(row.data)) throw new LocalStoreError('unknown_file', `File ${id} is not stored on this device`)
      await database.records.put({ ...row, data: { ...row.data, upload: 'uploaded' } })
    })
  } catch (error) {
    throw toStoreError(error)
  }
}
