// Date and time helpers for work records. Working dates are business dates in the workspace time
// zone; periods and breaks are complete instants with an offset (BR-019), so overnight work keeps its
// start date and daylight-saving changes are handled.
import type { ClockTime, ISODate, ISODateTime } from '../../../mocks/types'
import { formatDate } from '../../../lib/format'

const pad = (n: number) => String(n).padStart(2, '0')

/** Today's business date in the time zone, 'YYYY-MM-DD'. */
export function businessToday(timeZone: string, now = new Date()): ISODate {
  return new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now)
}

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

/** UTC offset of the time zone at an instant, in minutes (e.g. 60 in Madrid in winter). */
function offsetMinutesAt(epochMs: number, timeZone: string): number {
  const name = new Intl.DateTimeFormat('en-US', { timeZone, timeZoneName: 'longOffset' })
    .formatToParts(new Date(epochMs))
    .find((p) => p.type === 'timeZoneName')?.value
  const match = name?.match(/GMT([+-])(\d{2}):(\d{2})/)
  if (!match) return 0
  const minutes = Number(match[2]) * 60 + Number(match[3])
  return match[1] === '-' ? -minutes : minutes
}

/** Instant at wall-clock `time` on `date` in the time zone, e.g. '2026-12-14T08:00:00+01:00'. */
export function instantAt(date: ISODate, time: ClockTime, timeZone: string): ISODateTime {
  const wallAsUtc = Date.parse(`${date}T${time}:00Z`)
  // Two passes find the right offset also on the days the clocks change.
  let offset = offsetMinutesAt(wallAsUtc, timeZone)
  offset = offsetMinutesAt(wallAsUtc - offset * 60_000, timeZone)
  const sign = offset < 0 ? '-' : '+'
  const abs = Math.abs(offset)
  return `${date}T${time}:00${sign}${pad(Math.floor(abs / 60))}:${pad(abs % 60)}`
}

/** Business date and wall-clock time of an instant in the time zone. */
export function zonedParts(instant: ISODateTime, timeZone: string): { date: ISODate; time: ClockTime } {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(new Date(instant))
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '00'
  return { date: `${get('year')}-${get('month')}-${get('day')}`, time: `${get('hour')}:${get('minute')}` }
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
