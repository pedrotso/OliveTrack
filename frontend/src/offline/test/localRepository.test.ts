import { afterEach, describe, expect, it, vi } from 'vitest'
import { openLocalDatabase } from '../db'
import { LocalStoreError } from '../types'
import { listOperations, nextSendableOperations, operationsFor, transitionOperation } from '../operations'
import { freshRepository, freshUser, makeAttendance, makeDelivery, makeEvidenceFile, makeProperty, makeTicket, makeWorker, resetDatabases, WORKSPACE } from './factories'

afterEach(resetDatabases)

describe('atomic local writes', () => {
  it('stores the record and its outbox entry together', async () => {
    const repository = freshRepository()
    const stored = await repository.save(WORKSPACE, 'workers', makeWorker('w1'))
    const database = await repository.database(WORKSPACE)
    expect(stored.sync).toBe('local')
    expect(stored.revision).toBe(1)
    expect(await database.records.count()).toBe(1)
    const operations = await listOperations(database)
    expect(operations).toHaveLength(1)
    expect(operations[0]).toMatchObject({ entityKind: 'workers', entityId: 'w1', kind: 'create', state: 'pending', baseRevision: null })
    expect(await repository.get(WORKSPACE, 'workers', 'w1')).toEqual(stored)
    expect(await repository.list(WORKSPACE, 'workers')).toEqual([stored])
  })

  it('leaves no proposal without an outbox entry when the outbox write is interrupted', async () => {
    const repository = freshRepository()
    const database = await repository.database(WORKSPACE)
    vi.spyOn(database.outbox, 'add').mockRejectedValueOnce(new Error('interrupted'))
    await expect(repository.save(WORKSPACE, 'workers', makeWorker('w1'))).rejects.toBeInstanceOf(LocalStoreError)
    expect(await database.records.count()).toBe(0)
    expect(await database.outbox.count()).toBe(0)
  })

  it('leaves no outbox entry without a proposal when the record write is interrupted', async () => {
    const repository = freshRepository()
    const database = await repository.database(WORKSPACE)
    vi.spyOn(database.records, 'put').mockRejectedValueOnce(new Error('interrupted'))
    await expect(repository.save(WORKSPACE, 'workers', makeWorker('w1'))).rejects.toBeInstanceOf(LocalStoreError)
    expect(await database.records.count()).toBe(0)
    expect(await database.outbox.count()).toBe(0)
  })

  it('reports a full device as a quota error before any local confirmation', async () => {
    const repository = freshRepository()
    const database = await repository.database(WORKSPACE)
    const quota = Object.assign(new Error('full'), { name: 'QuotaExceededError' })
    vi.spyOn(database.outbox, 'add').mockRejectedValueOnce(quota)
    await expect(repository.save(WORKSPACE, 'workers', makeWorker('w1'))).rejects.toMatchObject({ reason: 'quota' })
    expect(await database.records.count()).toBe(0)
  })

  it('rejects a record from another workspace', async () => {
    const repository = freshRepository()
    await expect(repository.save(WORKSPACE, 'properties', makeProperty('p1', 'other-ws'))).rejects.toMatchObject({ reason: 'workspace_mismatch' })
  })
})

describe('operation identity and ordering', () => {
  it('keeps one operation while the edit has not been sent', async () => {
    const repository = freshRepository()
    await repository.save(WORKSPACE, 'workers', makeWorker('w1'))
    const database = await repository.database(WORKSPACE)
    const [first] = await listOperations(database)
    const edited = { ...makeWorker('w1'), fullName: 'Edited' }
    const stored = await repository.save(WORKSPACE, 'workers', edited)
    const operations = await listOperations(database)
    expect(operations).toHaveLength(1)
    expect(operations[0]?.operationId).toBe(first?.operationId)
    expect(operations[0]?.payload).toMatchObject({ fullName: 'Edited' })
    expect(stored.revision).toBe(2)
  })

  it('chains a new operation behind one that is already being sent', async () => {
    const repository = freshRepository()
    await repository.save(WORKSPACE, 'workers', makeWorker('w1'))
    const database = await repository.database(WORKSPACE)
    const [first] = await listOperations(database)
    await transitionOperation(database, first!.operationId, 'synchronising')
    const stored = await repository.save(WORKSPACE, 'workers', { ...makeWorker('w1'), fullName: 'Second' })
    const operations = await operationsFor(database, 'workers', 'w1')
    expect(operations).toHaveLength(2)
    expect(operations[1]).toMatchObject({ kind: 'update', dependsOn: [first!.operationId], baseRevision: null })
    expect(stored.sync).toBe('sending')
  })

  it('queues a worker before the attendance and the delivery that reference it', async () => {
    const repository = freshRepository()
    await repository.save(WORKSPACE, 'workers', makeWorker('w1'))
    await repository.save(WORKSPACE, 'attendance', makeAttendance('a1', 'w1'))
    await repository.save(WORKSPACE, 'deliveries', makeDelivery('d1', 'w1'))
    await repository.save(WORKSPACE, 'tickets', makeTicket('t1', 'd1'))
    const database = await repository.database(WORKSPACE)
    const operations = await listOperations(database)
    const byEntity = (id: string) => operations.find((operation) => operation.entityId === id)!
    expect(byEntity('a1').dependsOn).toEqual([byEntity('w1').operationId])
    expect(byEntity('d1').dependsOn).toEqual([byEntity('w1').operationId])
    expect(byEntity('t1').dependsOn).toEqual([byEntity('d1').operationId])

    expect((await nextSendableOperations(database)).map((operation) => operation.entityId)).toEqual(['w1'])
    await transitionOperation(database, byEntity('w1').operationId, 'synchronising')
    await transitionOperation(database, byEntity('w1').operationId, 'accepted', { serverRevision: 1 })
    expect((await nextSendableOperations(database)).map((operation) => operation.entityId)).toEqual(['a1', 'd1'])
  })

  it('does not depend on parents that were already accepted', async () => {
    const repository = freshRepository()
    await repository.save(WORKSPACE, 'workers', makeWorker('w1'))
    const database = await repository.database(WORKSPACE)
    const [worker] = await listOperations(database)
    await transitionOperation(database, worker!.operationId, 'synchronising')
    await transitionOperation(database, worker!.operationId, 'accepted', { serverRevision: 1 })
    await repository.save(WORKSPACE, 'attendance', makeAttendance('a1', 'w1'))
    const attendance = (await operationsFor(database, 'attendance', 'a1'))[0]
    expect(attendance?.dependsOn).toEqual([])
  })
})

describe('outbox states', () => {
  it('follows the allowed transitions and records attempts', async () => {
    const repository = freshRepository()
    await repository.save(WORKSPACE, 'workers', makeWorker('w1'))
    const database = await repository.database(WORKSPACE)
    const [operation] = await listOperations(database)
    const id = operation!.operationId

    await expect(transitionOperation(database, id, 'accepted')).rejects.toMatchObject({ reason: 'invalid_transition' })
    await transitionOperation(database, id, 'synchronising')
    const failed = await transitionOperation(database, id, 'transmission_failed', { error: 'offline' })
    expect(failed).toMatchObject({ attempts: 1, lastError: 'offline' })
    expect((await repository.get(WORKSPACE, 'workers', 'w1'))?.sync).toBe('local')
    await transitionOperation(database, id, 'pending')
    await transitionOperation(database, id, 'synchronising')
    await transitionOperation(database, id, 'outcome_uncertain')
    await transitionOperation(database, id, 'synchronising')
    const accepted = await transitionOperation(database, id, 'accepted', { serverRevision: 7 })
    expect(accepted).toMatchObject({ state: 'accepted', attempts: 3, lastError: null })
    const row = await database.records.get(['workers', 'w1'])
    expect(row).toMatchObject({ acceptedRevision: 7 })
    expect(row?.data).toMatchObject({ sync: 'accepted', revision: 7 })
    await expect(transitionOperation(database, id, 'pending')).rejects.toMatchObject({ reason: 'invalid_transition' })
    await expect(transitionOperation(database, 'missing', 'pending')).rejects.toMatchObject({ reason: 'unknown_operation' })
  })

  it('marks the record for review when the server reports a conflict', async () => {
    const repository = freshRepository()
    await repository.save(WORKSPACE, 'workers', makeWorker('w1'))
    const database = await repository.database(WORKSPACE)
    const [operation] = await listOperations(database)
    await transitionOperation(database, operation!.operationId, 'synchronising')
    await transitionOperation(database, operation!.operationId, 'conflicted', { error: 'stale base revision' })
    expect((await repository.get(WORKSPACE, 'workers', 'w1'))?.sync).toBe('review')
    expect(await nextSendableOperations(database)).toEqual([])
  })
})

describe('removal', () => {
  it('cancels a record that was never sent', async () => {
    const repository = freshRepository()
    await repository.save(WORKSPACE, 'workers', makeWorker('w1'))
    await repository.remove(WORKSPACE, 'workers', 'w1')
    const database = await repository.database(WORKSPACE)
    expect(await database.records.count()).toBe(0)
    expect(await database.outbox.count()).toBe(0)
  })

  it('refuses to cancel a record that other pending changes depend on', async () => {
    const repository = freshRepository()
    await repository.save(WORKSPACE, 'workers', makeWorker('w1'))
    await repository.save(WORKSPACE, 'attendance', makeAttendance('a1', 'w1'))
    await expect(repository.remove(WORKSPACE, 'workers', 'w1')).rejects.toMatchObject({ reason: 'has_dependants' })
    expect(await repository.get(WORKSPACE, 'workers', 'w1')).toBeDefined()
  })

  it('refuses to cancel a record while it is being sent', async () => {
    const repository = freshRepository()
    await repository.save(WORKSPACE, 'workers', makeWorker('w1'))
    const database = await repository.database(WORKSPACE)
    const [operation] = await listOperations(database)
    await transitionOperation(database, operation!.operationId, 'synchronising')
    await expect(repository.remove(WORKSPACE, 'workers', 'w1')).rejects.toMatchObject({ reason: 'operation_in_flight' })
  })

  it('hides an accepted record behind a pending delete and restores it if rejected', async () => {
    const repository = freshRepository()
    const database = await repository.database(WORKSPACE)
    await database.records.put({ kind: 'workers', id: 'w1', acceptedRevision: 3, pendingDelete: false, data: { ...makeWorker('w1'), revision: 3 } })
    await repository.remove(WORKSPACE, 'workers', 'w1')
    expect(await repository.list(WORKSPACE, 'workers')).toEqual([])
    const [operation] = await listOperations(database)
    expect(operation).toMatchObject({ kind: 'delete', baseRevision: 3, payload: null })
    await expect(repository.save(WORKSPACE, 'workers', makeWorker('w1'))).rejects.toMatchObject({ reason: 'pending_delete' })
    await transitionOperation(database, operation!.operationId, 'synchronising')
    await transitionOperation(database, operation!.operationId, 'rejected', { error: 'in use' })
    expect(await repository.get(WORKSPACE, 'workers', 'w1')).toBeDefined()
  })

  it('removes the record and leaves a deletion marker once the delete is accepted', async () => {
    const repository = freshRepository()
    const database = await repository.database(WORKSPACE)
    await database.records.put({ kind: 'workers', id: 'w1', acceptedRevision: 3, pendingDelete: false, data: { ...makeWorker('w1'), revision: 3 } })
    await repository.remove(WORKSPACE, 'workers', 'w1')
    const [operation] = await listOperations(database)
    await transitionOperation(database, operation!.operationId, 'synchronising')
    await transitionOperation(database, operation!.operationId, 'accepted', { serverRevision: 4 })
    expect(await database.records.count()).toBe(0)
    expect(await database.tombstones.get(['workers', 'w1'])).toMatchObject({ revision: 4 })
  })
})

describe('account and workspace isolation', () => {
  it('keeps each account and workspace in its own database', async () => {
    const userA = freshUser()
    const userB = freshUser()
    const repositoryA = freshRepository(userA)
    const repositoryB = freshRepository(userB)
    await repositoryA.save(WORKSPACE, 'workers', makeWorker('w1'))
    await repositoryA.save('ws-test-2', 'properties', makeProperty('p1', 'ws-test-2'))
    expect(await repositoryB.list(WORKSPACE, 'workers')).toEqual([])
    expect(await repositoryA.list(WORKSPACE, 'properties')).toEqual([])
    expect(await repositoryA.list('ws-test-2', 'workers')).toEqual([])
    expect(openLocalDatabase(userA, WORKSPACE).name).not.toBe(openLocalDatabase(userB, WORKSPACE).name)
  })

  it('keeps pending proposals after the databases are closed and reopened', async () => {
    const userId = freshUser()
    await freshRepository(userId).save(WORKSPACE, 'workers', makeWorker('w1'))
    await resetDatabases()
    const reopened = freshRepository(userId)
    expect(await reopened.get(WORKSPACE, 'workers', 'w1')).toMatchObject({ sync: 'local' })
    expect(await listOperations(await reopened.database(WORKSPACE))).toHaveLength(1)
  })

  it('stores evidence file metadata as pending upload without an outbox entry', async () => {
    const repository = freshRepository()
    const stored = await repository.save(WORKSPACE, 'files', makeEvidenceFile('f1'))
    expect(stored.upload).toBe('pending')
    expect(await (await repository.database(WORKSPACE)).outbox.count()).toBe(0)
  })
})
