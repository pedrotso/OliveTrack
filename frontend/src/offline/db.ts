import Dexie, { type Table } from 'dexie'
import type { EntityKind, ID } from '../mocks/types'
import type { FileContent, FileReadiness, LocalRow, MetaEntry, OutboxOperation, PreparedSubset, Tombstone } from './types'

export class LocalDatabase extends Dexie {
  declare records: Table<LocalRow, [EntityKind, ID]>
  declare outbox: Table<OutboxOperation, number>
  declare tombstones: Table<Tombstone, [EntityKind, ID]>
  declare meta: Table<MetaEntry, string>
  declare manifest: Table<PreparedSubset, EntityKind>
  declare fileReadiness: Table<FileReadiness, ID>
  declare fileContent: Table<FileContent, ID>

  constructor(name: string) {
    super(name)
    this.version(1).stores({
      records: '[kind+id], kind',
      outbox: '++seq, &operationId, state, entityId, [entityKind+entityId]',
      tombstones: '[kind+id], deletedAt',
      meta: 'key',
      manifest: 'kind',
      fileReadiness: 'id',
      fileContent: 'id',
    })
  }
}

export function databaseName(userId: ID, workspaceId: ID): string {
  return `olivetrack:${encodeURIComponent(userId)}:${encodeURIComponent(workspaceId)}`
}

const registry = new Map<string, LocalDatabase>()

export function openLocalDatabase(userId: ID, workspaceId: ID): LocalDatabase {
  const name = databaseName(userId, workspaceId)
  let database = registry.get(name)
  if (!database) {
    database = new LocalDatabase(name)
    registry.set(name, database)
  }
  return database
}

export function closeLocalDatabases(): void {
  for (const database of registry.values()) database.close()
  registry.clear()
}
