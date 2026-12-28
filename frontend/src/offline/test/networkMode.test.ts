import { MutationObserver, onlineManager, QueryClient } from '@tanstack/react-query'
import { afterEach, describe, expect, it } from 'vitest'
import { LOCAL_NETWORK_MODE } from '../../data/hooks'
import type { Worker } from '../../mocks/types'
import { listOperations } from '../operations'
import { freshRepository, makeWorker, resetDatabases, WORKSPACE } from './factories'

afterEach(async () => {
  onlineManager.setOnline(true)
  await resetDatabases()
})

describe('saving through the query layer without a connection', () => {
  it('writes to the device instead of waiting for the network', async () => {
    const repository = freshRepository()
    onlineManager.setOnline(false)
    const observer = new MutationObserver(new QueryClient(), {
      networkMode: LOCAL_NETWORK_MODE,
      mutationFn: (record: Worker) => repository.save(WORKSPACE, 'workers', record),
    })

    const stored = await observer.mutate(makeWorker('w1'))

    expect(stored.sync).toBe('local')
    expect(await listOperations(await repository.database(WORKSPACE))).toHaveLength(1)
  })
})
