// Shared helpers for the fixture builders. Dates are relative to "today" as the business date in
// the workspace time zone (Europe/Madrid), so the dataset always looks current.
import type { ClockTime, ID, ISODate, ISODateTime, SyncMeta, SyncState } from '../types'

export const TIME_ZONE = 'Europe/Madrid'

export function businessToday(now = new Date(), timeZone = TIME_ZONE): ISODate {
  return new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now)
}

export function addDays(date: ISODate, days: number): ISODate {
  const d = new Date(`${date}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + days)
  return d.toISOString().slice(0, 10)
}

/** UTC offset of the time zone on a date, e.g. '+01:00' in winter and '+02:00' in summer. */
function offsetOn(date: ISODate, timeZone = TIME_ZONE): string {
  const name = new Intl.DateTimeFormat('en-US', { timeZone, timeZoneName: 'longOffset' })
    .formatToParts(new Date(`${date}T12:00:00Z`))
    .find((p) => p.type === 'timeZoneName')?.value
  const match = name?.match(/GMT([+-]\d{2}:\d{2})/)
  return match ? match[1] : '+00:00'
}

/** Inclusive list of numbers, e.g. range(5, 8) → [5, 6, 7, 8]. */
export const range = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => from + i)

export interface FixtureContext {
  today: ISODate
  /** Business date `offset` days from today. */
  day: (offset: number) => ISODate
  /** Instant at local wall-clock `time` on the day `offset` days from today. */
  at: (offset: number, time: ClockTime) => ISODateTime
  /** Sync metadata; `updated` defaults to 18:00 on day `offset`. */
  meta: (workspaceId: ID, id: ID, sync: SyncState, offset?: number, revision?: number) => SyncMeta
}

export function createContext(today: ISODate = businessToday()): FixtureContext {
  const day = (offset: number) => addDays(today, offset)
  const at = (offset: number, time: ClockTime) => `${day(offset)}T${time}:00${offsetOn(day(offset))}`
  return {
    today,
    day,
    at,
    meta: (workspaceId, id, sync, offset = -1, revision = 1) => ({
      id,
      workspaceId,
      revision,
      sync,
      updatedAt: at(offset, offset >= 0 ? '07:30' : '18:00'),
    }),
  }
}
