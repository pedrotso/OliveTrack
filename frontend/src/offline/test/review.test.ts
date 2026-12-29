import { afterEach, describe, expect, it } from 'vitest'
import type { LocalDatabase } from '../db'
import { listOperations, nextSendableOperations, operationsFor, transitionOperation } from '../operations'
import { applyAcceptedSnapshot } from '../prepared'
import type { OutboxState } from '../types'
import { freshRepository, freshUser, makeAttendance, makeWorker, resetDatabases, WORKSPACE } from './factories'

afterEach(resetDatabases)

const DAY = 24 * 60 * 60 * 1000

async function answer(database: LocalDatabase, entityId: string, state: OutboxState, serverRevision?: number): Promise<void> {
  const operation = (await listOperations(database, ['pending'])).find((candidate) => candidate.entityId === entityId)
  if (!operation) throw new Error(`No pending operation for ${entityId}`)
  await transitionOperation(database, operation.operationId, 'synchronising')
  await transitionOperation(database, operation.operationId, state, { serverRevision })
}

describe.each(['rejected', 'conflicted'] as const)('a new record answered as %s', (state) => {
  it('can be deleted from the device', async () => {
    const repository = freshRepository()
    const database = await repository.database(WORKSPACE)
    await repository.save(WORKSPACE, 'workers', makeWorker('w1'))
    await answer(database, 'w1', state)

    await repository.remove(WORKSPACE, 'workers', 'w1')

    expect(await repository.get(WORKSPACE, 'workers', 'w1')).toBeUndefined()
    expect(await listOperations(database)).toEqual([])
  })

  it('is sent again as a create once it is corrected', async () => {
    const repository = freshRepository()
    const database = await repository.database(WORKSPACE)
    await repository.save(WORKSPACE, 'workers', makeWorker('w1'))
    const [failed] = await listOperations(database)
    await answer(database, 'w1', state)

    const corrected = await repository.save(WORKSPACE, 'workers', { ...makeWorker('w1'), fullName: 'Corrected' })

    expect(corrected.sync).toBe('local')
    const operations = await operationsFor(database, 'workers', 'w1')
    expect(operations).toHaveLength(1)
    expect(operations[0]).toMatchObject({ kind: 'create', state: 'pending', baseRevision: null, dependsOn: [] })
    expect(operations[0]?.payload).toMatchObject({ fullName: 'Corrected' })
    expect(operations[0]?.operationId).not.toBe(failed?.operationId)
  })

  it('leaves review and releases its dependants once the correction is accepted', async () => {
    const repository = freshRepository()
    const database = await repository.database(WORKSPACE)
    await repository.save(WORKSPACE, 'workers', makeWorker('w1'))
    await repository.save(WORKSPACE, 'attendance', makeAttendance('a1', 'w1'))
    await answer(database, 'w1', state)
    expect(await nextSendableOperations(database)).toEqual([])

    await repository.save(WORKSPACE, 'workers', { ...makeWorker('w1'), fullName: 'Corrected' })
    expect((await nextSendableOperations(database)).map((operation) => operation.entityId)).toEqual(['w1'])
    await answer(database, 'w1', 'accepted', 1)

    expect(await repository.get(WORKSPACE, 'workers', 'w1')).toMatchObject({ sync: 'accepted', revision: 1 })
    expect((await nextSendableOperations(database)).map((operation) => operation.entityId)).toEqual(['a1'])
  })
})

describe('corrections after a failed answer', () => {
  it('turns an edit queued behind a rejected create into the new create', async () => {
    const repository = freshRepository()
    const database = await repository.database(WORKSPACE)
    await repository.save(WORKSPACE, 'workers', makeWorker('w1'))
    const [create] = await listOperations(database)
    await transitionOperation(database, create!.operationId, 'synchronising')
    await repository.save(WORKSPACE, 'workers', { ...makeWorker('w1'), fullName: 'Queued' })
    await repository.save(WORKSPACE, 'attendance', makeAttendance('a1', 'w1'))
    await transitionOperation(database, create!.operationId, 'rejected')
    expect(await repository.get(WORKSPACE, 'workers', 'w1')).toMatchObject({ sync: 'review' })

    await repository.save(WORKSPACE, 'workers', { ...makeWorker('w1'), fullName: 'Corrected' })

    const [operation, ...others] = await operationsFor(database, 'workers', 'w1')
    expect(others).toEqual([])
    expect(operation).toMatchObject({ kind: 'create', state: 'pending', baseRevision: null, dependsOn: [] })
    expect((await operationsFor(database, 'attendance', 'a1'))[0]?.dependsOn).toEqual([operation!.operationId])
  })

  it('sends the correction of a rejected update with the accepted revision', async () => {
    const repository = freshRepository()
    const database = await repository.database(WORKSPACE)
    await applyAcceptedSnapshot(database, 'workers', [{ ...makeWorker('w1'), revision: 3 }])
    await repository.save(WORKSPACE, 'workers', { ...makeWorker('w1'), fullName: 'Wrong' })
    await answer(database, 'w1', 'rejected')

    await repository.save(WORKSPACE, 'workers', { ...makeWorker('w1'), fullName: 'Corrected' })

    const operations = await operationsFor(database, 'workers', 'w1')
    expect(operations).toHaveLength(1)
    expect(operations[0]).toMatchObject({ kind: 'update', baseRevision: 3, dependsOn: [] })
    await answer(database, 'w1', 'accepted', 4)
    expect(await repository.get(WORKSPACE, 'workers', 'w1')).toMatchObject({ sync: 'accepted', revision: 4 })
  })

  it('can delete an accepted record after a rejected update or a rejected delete', async () => {
    const repository = freshRepository()
    const database = await repository.database(WORKSPACE)
    await applyAcceptedSnapshot(database, 'workers', [{ ...makeWorker('w1'), revision: 3 }])
    await repository.save(WORKSPACE, 'workers', { ...makeWorker('w1'), fullName: 'Wrong' })
    await answer(database, 'w1', 'rejected')

    await repository.remove(WORKSPACE, 'workers', 'w1')
    expect(await nextSendableOperations(database)).toMatchObject([{ kind: 'delete', baseRevision: 3, dependsOn: [] }])
    await answer(database, 'w1', 'rejected')

    await repository.remove(WORKSPACE, 'workers', 'w1')
    expect(await nextSendableOperations(database)).toMatchObject([{ kind: 'delete', baseRevision: 3, dependsOn: [] }])
    await answer(database, 'w1', 'accepted', 4)
    expect(await listOperations(database, ['rejected'])).toEqual([])
    expect(await repository.get(WORKSPACE, 'workers', 'w1')).toBeUndefined()
  })

  it('gives a queued edit the accepted revision when the record is deleted after a rejection', async () => {
    const repository = freshRepository()
    const database = await repository.database(WORKSPACE)
    await applyAcceptedSnapshot(database, 'workers', [{ ...makeWorker('w1'), revision: 3 }])
    await repository.save(WORKSPACE, 'workers', { ...makeWorker('w1'), fullName: 'Sent' })
    const [sent] = await listOperations(database)
    await transitionOperation(database, sent!.operationId, 'synchronising')
    await repository.save(WORKSPACE, 'workers', { ...makeWorker('w1'), fullName: 'Queued' })
    await transitionOperation(database, sent!.operationId, 'rejected')

    await repository.remove(WORKSPACE, 'workers', 'w1')

    const [queued, deletion] = await operationsFor(database, 'workers', 'w1')
    expect(queued).toMatchObject({ kind: 'update', baseRevision: 3, dependsOn: [] })
    expect(deletion).toMatchObject({ kind: 'delete', baseRevision: null, dependsOn: [queued!.operationId] })
  })

  it.each(['rejected', 'conflicted'] as const)('still sends a queued delete when the edit before it is %s', async (state) => {
    const repository = freshRepository()
    const database = await repository.database(WORKSPACE)
    await applyAcceptedSnapshot(database, 'workers', [{ ...makeWorker('w1'), revision: 3 }])
    await repository.save(WORKSPACE, 'workers', { ...makeWorker('w1'), fullName: 'Sent' })
    const [sent] = await listOperations(database)
    await transitionOperation(database, sent!.operationId, 'synchronising')
    await repository.remove(WORKSPACE, 'workers', 'w1')

    await transitionOperation(database, sent!.operationId, state)

    const [deletion, ...others] = await nextSendableOperations(database)
    expect(others).toEqual([])
    expect(deletion).toMatchObject({ kind: 'delete', baseRevision: 3, dependsOn: [] })
    await transitionOperation(database, deletion!.operationId, 'synchronising')
    await transitionOperation(database, deletion!.operationId, 'accepted', { serverRevision: 4 })
    expect(await database.records.get(['workers', 'w1'])).toBeUndefined()
    expect(await listOperations(database, ['rejected', 'conflicted'])).toEqual([])
  })

  it('still refuses to delete a new record whose outcome is unknown', async () => {
    const repository = freshRepository()
    const database = await repository.database(WORKSPACE)
    await repository.save(WORKSPACE, 'workers', makeWorker('w1'))
    await answer(database, 'w1', 'outcome_uncertain')
    await expect(repository.remove(WORKSPACE, 'workers', 'w1')).rejects.toMatchObject({ reason: 'operation_in_flight' })
  })
})

describe('inactivity clean-up in the app', () => {
  it('clears the accepted cache when the app is opened after 30 days, keeping proposals', async () => {
    const userId = freshUser()
    const start = new Date('2026-12-01T10:00:00.000Z')
    const first = freshRepository(userId, () => start)
    await applyAcceptedSnapshot(await first.database(WORKSPACE), 'workers', [{ ...makeWorker('w1'), revision: 1 }])
    await first.save(WORKSPACE, 'workers', makeWorker('w2'))
    await resetDatabases()

    const later = freshRepository(userId, () => new Date(start.getTime() + 31 * DAY))
    expect((await later.list(WORKSPACE, 'workers')).map((worker) => worker.id)).toEqual(['w2'])
  })

  it('keeps the cache of an app that stays open and in use for more than 30 days', async () => {
    const userId = freshUser()
    let now = new Date('2026-12-01T10:00:00.000Z')
    const repository = freshRepository(userId, () => now)
    await applyAcceptedSnapshot(await repository.database(WORKSPACE), 'workers', [{ ...makeWorker('w1'), revision: 1 }])
    for (let day = 0; day < 35; day += 5) {
      now = new Date(now.getTime() + 5 * DAY)
      await repository.list(WORKSPACE, 'workers')
    }
    await resetDatabases()

    const reopened = freshRepository(userId, () => new Date(now.getTime() + DAY))
    expect(await reopened.list(WORKSPACE, 'workers')).toHaveLength(1)
  })
})
