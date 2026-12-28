import { afterEach, describe, expect, it } from 'vitest'
import { applyAcceptedSnapshot, applyDeletionMarkers, cleanupLocalStore, removeInaccessible } from '../prepared'
import { listOperations, transitionOperation } from '../operations'
import { META_LAST_ACTIVE, setMeta } from '../meta'
import { freshRepository, makeEvidenceFile, makeProperty, makeWorker, resetDatabases, WORKSPACE } from './factories'

afterEach(resetDatabases)

const DAY = 24 * 60 * 60 * 1000

describe('prepared subsets', () => {
  it('stores accepted records with a manifest entry', async () => {
    const repository = freshRepository()
    const database = await repository.database(WORKSPACE)
    const result = await applyAcceptedSnapshot(database, 'workers', [{ ...makeWorker('w1'), revision: 4 }, { ...makeWorker('w2'), revision: 2 }])
    expect(result).toMatchObject({ applied: 2, removed: 0 })
    expect(await repository.get(WORKSPACE, 'workers', 'w1')).toMatchObject({ revision: 4, sync: 'accepted' })
    expect((await database.records.get(['workers', 'w1']))?.acceptedRevision).toBe(4)
    expect(await database.manifest.get('workers')).toMatchObject({ count: 2 })
  })

  it('never overwrites a record that has a pending proposal', async () => {
    const repository = freshRepository()
    const database = await repository.database(WORKSPACE)
    await repository.save(WORKSPACE, 'workers', { ...makeWorker('w1'), fullName: 'Local edit' })
    const result = await applyAcceptedSnapshot(database, 'workers', [{ ...makeWorker('w1'), fullName: 'Central', revision: 9 }])
    expect(result.skippedProtected).toBe(1)
    expect(await repository.get(WORKSPACE, 'workers', 'w1')).toMatchObject({ fullName: 'Local edit', sync: 'local' })
  })

  it('drops accepted records that are no longer in the prepared subset and keeps proposals', async () => {
    const repository = freshRepository()
    const database = await repository.database(WORKSPACE)
    await applyAcceptedSnapshot(database, 'workers', [{ ...makeWorker('w1'), revision: 1 }, { ...makeWorker('w2'), revision: 1 }])
    await repository.save(WORKSPACE, 'workers', makeWorker('w3'))
    const result = await applyAcceptedSnapshot(database, 'workers', [{ ...makeWorker('w1'), revision: 1 }])
    expect(result.removed).toBe(1)
    const ids = (await repository.list(WORKSPACE, 'workers')).map((worker) => worker.id).sort()
    expect(ids).toEqual(['w1', 'w3'])
  })
})

describe('deletion markers', () => {
  it('does not revive a deleted record from an older snapshot', async () => {
    const repository = freshRepository()
    const database = await repository.database(WORKSPACE)
    await applyAcceptedSnapshot(database, 'workers', [{ ...makeWorker('w1'), revision: 3 }])
    await applyDeletionMarkers(database, [{ kind: 'workers', id: 'w1', revision: 4 }])
    expect(await repository.get(WORKSPACE, 'workers', 'w1')).toBeUndefined()
    const stale = await applyAcceptedSnapshot(database, 'workers', [{ ...makeWorker('w1'), revision: 3 }])
    expect(stale).toMatchObject({ applied: 0, skippedDeleted: 1 })
    expect(await repository.get(WORKSPACE, 'workers', 'w1')).toBeUndefined()
  })

  it('accepts a newer revision of the same id after the marker', async () => {
    const repository = freshRepository()
    const database = await repository.database(WORKSPACE)
    await applyDeletionMarkers(database, [{ kind: 'workers', id: 'w1', revision: 4 }])
    const result = await applyAcceptedSnapshot(database, 'workers', [{ ...makeWorker('w1'), revision: 5 }])
    expect(result.applied).toBe(1)
  })

  it('keeps a record with a pending proposal for review when it was deleted centrally', async () => {
    const repository = freshRepository()
    const database = await repository.database(WORKSPACE)
    await repository.save(WORKSPACE, 'workers', makeWorker('w1'))
    const removed = await applyDeletionMarkers(database, [{ kind: 'workers', id: 'w1', revision: 1 }])
    expect(removed).toBe(0)
    expect(await repository.get(WORKSPACE, 'workers', 'w1')).toBeDefined()
  })
})

describe('access reduction', () => {
  it('removes inaccessible prepared data, keeps proposals and creates no operation', async () => {
    const repository = freshRepository()
    const database = await repository.database(WORKSPACE)
    await applyAcceptedSnapshot(database, 'properties', [{ ...makeProperty('p1'), revision: 1 }, { ...makeProperty('p2'), revision: 1 }])
    await applyAcceptedSnapshot(database, 'workers', [{ ...makeWorker('w1'), revision: 1 }])
    await repository.save(WORKSPACE, 'properties', { ...makeProperty('p2'), name: 'Edited offline' })
    const before = await listOperations(database)

    const removed = await removeInaccessible(database, (kind, record) => kind === 'properties' && record.id === 'p1')

    expect(removed).toBe(1)
    expect((await repository.list(WORKSPACE, 'properties')).map((property) => property.id).sort()).toEqual(['p1', 'p2'])
    expect(await repository.list(WORKSPACE, 'workers')).toEqual([])
    expect(await listOperations(database)).toEqual(before)
  })

  it('removes the file content of inaccessible files', async () => {
    const repository = freshRepository()
    const database = await repository.database(WORKSPACE)
    await applyAcceptedSnapshot(database, 'files', [makeEvidenceFile('f1')])
    await database.fileContent.put({ id: 'f1', blob: new Blob(['x']) })
    await database.fileReadiness.put({ id: 'f1', state: 'ready', sizeBytes: 1, updatedAt: new Date().toISOString() })
    await removeInaccessible(database, () => false)
    expect(await database.fileContent.count()).toBe(0)
    expect(await database.fileReadiness.count()).toBe(0)
  })
})

describe('retention clean-up', () => {
  it('clears the accepted cache after 30 days of inactivity but never the proposals', async () => {
    const repository = freshRepository()
    const database = await repository.database(WORKSPACE)
    await applyAcceptedSnapshot(database, 'workers', [{ ...makeWorker('w1'), revision: 1 }])
    await repository.save(WORKSPACE, 'workers', makeWorker('w2'))
    await applyDeletionMarkers(database, [{ kind: 'workers', id: 'w9', revision: 2 }], new Date())
    const later = new Date(Date.now() + 31 * DAY)

    const result = await cleanupLocalStore(database, later)

    expect(result).toMatchObject({ expired: true, removedRecords: 1, prunedMarkers: 0 })
    expect((await repository.list(WORKSPACE, 'workers')).map((worker) => worker.id)).toEqual(['w2'])
    expect(await database.tombstones.get(['workers', 'w9'])).toBeDefined()
    expect(await database.manifest.count()).toBe(0)
  })

  it('keeps the accepted cache while the device is in regular use', async () => {
    const repository = freshRepository()
    const database = await repository.database(WORKSPACE)
    await applyAcceptedSnapshot(database, 'workers', [{ ...makeWorker('w1'), revision: 1 }])
    const result = await cleanupLocalStore(database, new Date(Date.now() + 10 * DAY))
    expect(result).toMatchObject({ expired: false, removedRecords: 0 })
    expect(await repository.list(WORKSPACE, 'workers')).toHaveLength(1)
  })

  it('prunes deletion markers after 90 days and old accepted operations after 30', async () => {
    const repository = freshRepository()
    const database = await repository.database(WORKSPACE)
    await applyDeletionMarkers(database, [{ kind: 'workers', id: 'w9', revision: 2 }], new Date(Date.now() - 91 * DAY))
    await applyDeletionMarkers(database, [{ kind: 'workers', id: 'w8', revision: 2 }], new Date(Date.now() - 10 * DAY))
    await repository.save(WORKSPACE, 'workers', makeWorker('w1'))
    const [operation] = await listOperations(database)
    await transitionOperation(database, operation!.operationId, 'synchronising', { now: new Date(Date.now() - 40 * DAY) })
    await transitionOperation(database, operation!.operationId, 'accepted', { serverRevision: 1, now: new Date(Date.now() - 40 * DAY) })
    await setMeta(database, META_LAST_ACTIVE, new Date().toISOString())

    const result = await cleanupLocalStore(database, new Date())

    expect(result).toMatchObject({ prunedMarkers: 1, prunedOperations: 1, expired: false })
    expect(await database.tombstones.get(['workers', 'w8'])).toBeDefined()
    expect(await database.tombstones.get(['workers', 'w9'])).toBeUndefined()
  })
})
