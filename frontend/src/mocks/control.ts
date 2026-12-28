// Controls for the mock data source, used by the dev toolbar (and tests). Kept apart from the
// .tsx files so those only export components.
import { allRecords, delay, mockState } from './store'

/** Records saved while offline stay 'local'; online saves are 'accepted' at once. */
export function setMockOnline(online: boolean): void {
  mockState.online = online
}

/** Simulated network latency of every repository call (default 250 ms, 0 in tests). */
export function setMockLatency(ms: number): void {
  mockState.latencyMs = Math.max(0, ms)
}

/** Back to the original fixtures, with dates recomputed from today. */
export function resetMockData(): void {
  mockState.dataset = null
}

/**
 * Simulates the outbox: every 'local' record becomes 'sending' at once, then all 'sending' records
 * become 'accepted' after `delayMs`. 'review' records are left alone; pending uploads complete.
 * Does nothing while offline. Resolves with the number of records accepted.
 */
export async function sendPendingMock(delayMs = 800): Promise<number> {
  if (!mockState.online) return 0
  const records = await allRecords()
  const files = records.filter((r) => 'upload' in r && r.upload === 'pending')
  const inFlight = records.filter((r) => 'sync' in r && (r.sync === 'local' || r.sync === 'sending'))
  for (const r of inFlight) if ('sync' in r) r.sync = 'sending'
  await delay(delayMs)
  // Connection lost meanwhile: the records go back to waiting on the phone.
  const delivered = mockState.online
  for (const r of inFlight) {
    if ('sync' in r && r.sync === 'sending') {
      r.sync = delivered ? 'accepted' : 'local'
      if (delivered) r.updatedAt = new Date().toISOString()
    }
  }
  if (!delivered) return 0
  for (const f of files) if ('upload' in f && f.upload === 'pending') f.upload = 'uploaded'
  return inFlight.length + files.length
}
