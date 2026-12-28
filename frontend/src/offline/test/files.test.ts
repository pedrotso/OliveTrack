import { afterEach, describe, expect, it, vi } from 'vitest'
import { isFileReady, markFileUploaded, prepareFile, readFile } from '../files'
import { applyAcceptedSnapshot, cleanupLocalStore } from '../prepared'
import { freshRepository, freshUser, makeEvidenceFile, resetDatabases, WORKSPACE } from './factories'

afterEach(resetDatabases)

describe('file preparation', () => {
  it('marks a file ready only after its content is stored', async () => {
    const database = await freshRepository().database(WORKSPACE)
    const result = await prepareFile(database, 'f1', 5, async () => new Blob(['hello']))
    expect(result).toMatchObject({ state: 'ready', sizeBytes: 5 })
    expect(await isFileReady(database, 'f1')).toBe(true)
    expect((await readFile(database, 'f1'))?.size).toBe(5)
  })

  it('does not report ready when the download fails', async () => {
    const database = await freshRepository().database(WORKSPACE)
    const result = await prepareFile(database, 'f1', 5, async () => {
      throw new Error('network')
    })
    expect(result.state).toBe('failed')
    expect(await isFileReady(database, 'f1')).toBe(false)
    expect(await readFile(database, 'f1')).toBeUndefined()
  })

  it('does not report ready when storing the content fails', async () => {
    const database = await freshRepository().database(WORKSPACE)
    const quota = Object.assign(new Error('full'), { name: 'QuotaExceededError' })
    vi.spyOn(database.fileContent, 'put').mockRejectedValueOnce(quota)
    await expect(prepareFile(database, 'f1', 5, async () => new Blob(['hello']))).rejects.toMatchObject({ reason: 'quota' })
    expect(await isFileReady(database, 'f1')).toBe(false)
    expect((await database.fileReadiness.get('f1'))?.state).toBe('failed')
    expect(await database.fileContent.count()).toBe(0)
  })

  it('treats an interrupted preparation as not ready', async () => {
    const database = await freshRepository().database(WORKSPACE)
    await database.fileReadiness.put({ id: 'f1', state: 'preparing', sizeBytes: 5, updatedAt: new Date().toISOString() })
    expect(await isFileReady(database, 'f1')).toBe(false)
  })

  it('does not trust a ready flag without content', async () => {
    const database = await freshRepository().database(WORKSPACE)
    await database.fileReadiness.put({ id: 'f1', state: 'ready', sizeBytes: 5, updatedAt: new Date().toISOString() })
    expect(await isFileReady(database, 'f1')).toBe(false)
  })
})

describe('evidence picked on this device', () => {
  it('keeps the content after the app is closed and the temporary URL is gone', async () => {
    const userId = freshUser()
    const url = URL.createObjectURL(new Blob(['ticket photo'], { type: 'image/jpeg' }))
    await freshRepository(userId).save(WORKSPACE, 'files', { ...makeEvidenceFile('f1'), url })
    URL.revokeObjectURL(url)
    await resetDatabases()

    const stored = await freshRepository(userId).get(WORKSPACE, 'files', 'f1')

    expect(stored?.url).not.toBe(url)
    expect(await (await fetch(stored!.url)).text()).toBe('ticket photo')
  })

  it('is not removed by a snapshot or by the clean-up until it is uploaded', async () => {
    const repository = freshRepository()
    const database = await repository.database(WORKSPACE)
    const url = URL.createObjectURL(new Blob(['ticket photo']))
    await repository.save(WORKSPACE, 'files', { ...makeEvidenceFile('f1'), url })
    const later = new Date(Date.now() + 40 * 24 * 60 * 60 * 1000)

    await applyAcceptedSnapshot(database, 'files', [])
    await cleanupLocalStore(database, later)
    expect(await isFileReady(database, 'f1')).toBe(true)

    await markFileUploaded(database, 'f1')
    await applyAcceptedSnapshot(database, 'files', [])
    expect(await repository.get(WORKSPACE, 'files', 'f1')).toBeUndefined()
    expect(await database.fileContent.count()).toBe(0)
  })
})
