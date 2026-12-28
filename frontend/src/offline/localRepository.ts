import type { DataRepository } from '../data/repository'
import type { EntityKind, EntityMap, ID } from '../mocks/types'
import { openLocalDatabase, type LocalDatabase } from './db'
import { readFile } from './files'
import { touchActive, toStoreError } from './meta'
import { removeProposal, saveProposal, type WriteContext } from './proposals'

export interface LocalRepositoryOptions {
  userId: ID
  now?: () => Date
  createId?: () => ID
  onOpen?: (database: LocalDatabase, workspaceId: ID) => Promise<void>
}

export interface LocalRepository extends DataRepository {
  database(workspaceId: ID): Promise<LocalDatabase>
}

export function createLocalRepository(options: LocalRepositoryOptions): LocalRepository {
  const now = options.now ?? (() => new Date())
  const createId = options.createId ?? (() => crypto.randomUUID())
  const opened = new Map<ID, Promise<LocalDatabase>>()

  async function open(workspaceId: ID): Promise<LocalDatabase> {
    const database = openLocalDatabase(options.userId, workspaceId)
    await database.open()
    await touchActive(database, now())
    if (options.onOpen) await options.onOpen(database, workspaceId)
    return database
  }

  function database(workspaceId: ID): Promise<LocalDatabase> {
    let promise = opened.get(workspaceId)
    if (!promise) {
      promise = open(workspaceId).catch((error: unknown) => {
        opened.delete(workspaceId)
        throw toStoreError(error)
      })
      opened.set(workspaceId, promise)
    }
    return promise
  }

  const objectUrls = new Map<ID, string>()

  async function withUsableUrl<K extends EntityKind>(db: LocalDatabase, kind: K, record: EntityMap[K]): Promise<EntityMap[K]> {
    if (kind !== 'files') return record
    let url = objectUrls.get(record.id)
    if (!url) {
      const content = await readFile(db, record.id)
      if (!content) return record
      url = URL.createObjectURL(content)
      objectUrls.set(record.id, url)
    }
    return { ...record, url }
  }

  async function context(workspaceId: ID): Promise<WriteContext> {
    return { database: await database(workspaceId), userId: options.userId, workspaceId, now, createId }
  }

  return {
    database,
    async list<K extends EntityKind>(workspaceId: ID, kind: K): Promise<EntityMap[K][]> {
      const db = await database(workspaceId)
      try {
        const rows = await db.records.where('kind').equals(kind).toArray()
        const visible = rows.filter((row) => !row.pendingDelete)
        return await Promise.all(visible.map((row) => withUsableUrl(db, kind, row.data as EntityMap[K])))
      } catch (error) {
        throw toStoreError(error)
      }
    },
    async get<K extends EntityKind>(workspaceId: ID, kind: K, id: ID): Promise<EntityMap[K] | undefined> {
      const db = await database(workspaceId)
      try {
        const row = await db.records.get([kind, id])
        return row && !row.pendingDelete ? await withUsableUrl(db, kind, row.data as EntityMap[K]) : undefined
      } catch (error) {
        throw toStoreError(error)
      }
    },
    async save<K extends EntityKind>(workspaceId: ID, kind: K, record: EntityMap[K]): Promise<EntityMap[K]> {
      return saveProposal(await context(workspaceId), kind, record)
    },
    async remove(workspaceId: ID, kind: EntityKind, id: ID): Promise<void> {
      await removeProposal(await context(workspaceId), kind, id)
      const url = objectUrls.get(id)
      if (kind === 'files' && url) {
        URL.revokeObjectURL(url)
        objectUrls.delete(id)
      }
    },
  }
}
