// Date and time helpers for work records. Working dates are business dates in the workspace time
// zone; periods and breaks are complete instants with an offset (BR-019), so overnight work keeps its
// start date and daylight-saving changes are handled.
import type { ClockTime, ISODate, ISODateTime } from '../../../mocks/types'
import { businessToday, formatDate, instantAt, zonedParts } from '../../../lib/format'

export { businessToday, instantAt, zonedParts }

const pad = (n: number) => String(n).padStart(2, '0')

export function addDays(date: ISODate, days: number): ISODate {
  const d = new Date(`${date}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + days)
  return d.toISOString().slice(0, 10)
}

export function isIsoDate(value: string | null | undefined): value is ISODate {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  return !Number.isNaN(Date.parse(`${value}T00:00:00Z`)) && new Date(`${value}T00:00:00Z`).toISOString().startsWith(value)
}

const weekdays = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']

/** 'YYYY-MM-DD' → 'Monday 14/12/2026'. */
export function formatWeekdayDate(date: ISODate): string {
  return `${weekdays[new Date(`${date}T00:00:00Z`).getUTCDay()]} ${formatDate(date)}`
}

export const epoch = (instant: ISODateTime) => Date.parse(instant)

/** Whole minutes between two instants (b − a). */
export function minutesBetween(a: ISODateTime, b: ISODateTime): number {
  return Math.round((epoch(b) - epoch(a)) / 60_000)
}

/** 450 → '7 h 30 min', 480 → '8 h', 45 → '45 min'. Durations are summed, never rounded per period (BR-019). */
export function formatMinutes(total: number): string {
  const h = Math.floor(total / 60)
  const m = total % 60
  if (h === 0) return `${m} min`
  return m === 0 ? `${h} h` : `${h} h ${pad(m)} min`
}

/** Instant of a clock time that belongs to a period starting at `startTime` on `date`: earlier times are the next day. */
export function instantAfter(date: ISODate, startTime: ClockTime, time: ClockTime, timeZone: string): ISODateTime {
  return instantAt(time < startTime ? addDays(date, 1) : date, time, timeZone)
}

/**
 * Time range of an instant pair as seen on the working date: '08:00–16:30', or with both dates when it
 * crosses midnight: '14/12 18:00 – 15/12 01:30'.
 */
export function formatRange(start: ISODateTime, end: ISODateTime | null, timeZone: string): string {
  const s = zonedParts(start, timeZone)
  if (!end) return `${s.time} – end missing`
  const e = zonedParts(end, timeZone)
  if (s.date === e.date) return `${s.time}–${e.time}`
  return `${formatDate(s.date).slice(0, 5)} ${s.time} – ${formatDate(e.date).slice(0, 5)} ${e.time}`
}

/** Current instant, for `updatedAt` of new records. */
export const nowIso = () => new Date().toISOString()
