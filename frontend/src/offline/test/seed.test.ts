import { afterEach, describe, expect, it } from 'vitest'
import { mockUsers } from '../../mocks'
import { collectionsFor } from '../../mocks/store'
import { WS_MAIN } from '../../mocks/fixtures/ids'
import { listOperations } from '../operations'
import { seedSyntheticWorkspace } from '../seed'
import type { EntityKind } from '../../mocks/types'
import { freshRepository, freshUser, resetDatabases } from './factories'

afterEach(resetDatabases)

describe('synthetic demonstration data', () => {
  it('loads every collection and one operation per record that is not accepted', async () => {
    const userId = freshUser()
    const repository = freshRepository(userId)
    const database = await repository.database(WS_MAIN)
    const result = await seedSyntheticWorkspace(database, userId, WS_MAIN)
    const collections = await collectionsFor(WS_MAIN)
    const expected = Object.values(collections).reduce((sum, items) => sum + items.length, 0)

    expect(result).toMatchObject({ seeded: true, records: expected })
    expect(await database.records.count()).toBe(expected)
    expect(await database.manifest.count()).toBe(Object.keys(collections).length)
    expect(result.operations).toBeGreaterThan(0)
    expect((await listOperations(database)).map((operation) => operation.state).sort()).toEqual(
      expect.arrayContaining(['pending', 'synchronising', 'conflicted']),
    )
    for (const kind of Object.keys(collections) as EntityKind[]) {
      expect(await repository.list(WS_MAIN, kind)).toHaveLength(collections[kind].length)
    }
  })

  it('seeds only once', async () => {
    const userId = freshUser()
    const database = await freshRepository(userId).database(WS_MAIN)
    await seedSyntheticWorkspace(database, userId, WS_MAIN)
    const again = await seedSyntheticWorkspace(database, userId, WS_MAIN)
    expect(again).toEqual({ seeded: false, records: 0, operations: 0 })
  })

  it('contains no real personal identifiers', async () => {
    const collections = await collectionsFor(WS_MAIN)
    const emails = [...mockUsers.map((user) => user.email)]
    for (const email of emails) expect(email).toMatch(/@example\.test$/)

    for (const worker of collections.workers) {
      if (worker.phone) expect(worker.phone).toMatch(/^\+34 ?600 ?000 ?0\d{2}$/)
      if (worker.idNumber) expect(worker.idNumber).toMatch(/^(99|X99|ZZ|000000)/)
    }
    const serialised = JSON.stringify(collections)
    const foreignEmails = serialised.match(/[\w.+-]+@[\w-]+\.[\w.]+/g)?.filter((email) => !email.endsWith('@example.test')) ?? []
    expect(foreignEmails).toEqual([])
  })
})
