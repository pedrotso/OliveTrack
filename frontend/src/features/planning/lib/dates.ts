// Business-date helpers for the schedule. Dates are 'YYYY-MM-DD' strings and never shift with the
// device time zone: the arithmetic runs in UTC on the calendar date only.
import type { ISODate } from '../../../mocks/types'

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/

export function isIsoDate(value: string | null | undefined): value is ISODate {
  return Boolean(value && ISO_DATE.test(value) && !Number.isNaN(Date.parse(`${value}T00:00:00Z`)))
}

/** Today's business date in the workspace time zone. */
export function businessToday(timeZone: string, now = new Date()): ISODate {
  return new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now)
}

const utc = (date: ISODate) => new Date(`${date}T00:00:00Z`)

export function addDays(date: ISODate, days: number): ISODate {
  const d = utc(date)
  d.setUTCDate(d.getUTCDate() + days)
  return d.toISOString().slice(0, 10)
}

/** Monday of the week that contains `date`. */
export function startOfWeek(date: ISODate): ISODate {
  return addDays(date, -((utc(date).getUTCDay() + 6) % 7))
}

/** The seven dates of the week of `date`, Monday first. */
export function weekDates(date: ISODate): ISODate[] {
  const monday = startOfWeek(date)
  return Array.from({ length: 7 }, (_, i) => addDays(monday, i))
}

export function weekdayName(date: ISODate, style: 'short' | 'long' = 'long'): string {
  return new Intl.DateTimeFormat('en-GB', { weekday: style, timeZone: 'UTC' }).format(utc(date))
}

/** 'DD/MM', for places where the year is obvious (the week strip, headings of this week). */
export function dayMonth(date: ISODate): string {
  const [, m, d] = date.split('-')
  return `${d}/${m}`
}
