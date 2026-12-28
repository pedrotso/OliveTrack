// Display formats required by USA-06: DD/MM/YYYY, 24-hour times, decimal comma,
// two decimals for percentages and EUR, source precision for weights and areas.

const pad = (n: number) => String(n).padStart(2, '0')

/** 'YYYY-MM-DD' → 'DD/MM/YYYY'. Business dates are not shifted by time zone. */
export function formatDate(isoDate: string | null | undefined): string {
  if (!isoDate) return ''
  const [y, m, d] = isoDate.slice(0, 10).split('-')
  return `${d}/${m}/${y}`
}

// Instants are shown and entered in the workspace time zone (workspace.timezone), never the device's.

/** Today's business date in the time zone, 'YYYY-MM-DD'. */
export function businessToday(timeZone: string, now = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now)
}

/** Business date and wall-clock time of an instant in the time zone. */
export function zonedParts(instant: string, timeZone: string): { date: string; time: string; seconds: string } {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(new Date(instant))
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '00'
  return { date: `${get('year')}-${get('month')}-${get('day')}`, time: `${get('hour')}:${get('minute')}`, seconds: get('second') }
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

/**
 * Instant at wall-clock `time` ('HH:MM' or 'HH:MM:SS') on `date` in the time zone,
 * e.g. '2026-12-14T08:00:00+01:00'. Compare instants with Date.parse, not as strings.
 */
export function instantAt(date: string, time: string, timeZone: string): string {
  const clock = time.length === 5 ? `${time}:00` : time
  const wallAsUtc = Date.parse(`${date}T${clock}Z`)
  // Two passes find the right offset also on the days the clocks change.
  let offset = offsetMinutesAt(wallAsUtc, timeZone)
  offset = offsetMinutesAt(wallAsUtc - offset * 60_000, timeZone)
  const sign = offset < 0 ? '-' : '+'
  const abs = Math.abs(offset)
  return `${date}T${clock}${sign}${pad(Math.floor(abs / 60))}:${pad(abs % 60)}`
}

/** Instant → 'HH:MM'. */
export function formatTime(isoDateTime: string | null | undefined, timeZone: string): string {
  return isoDateTime ? zonedParts(isoDateTime, timeZone).time : ''
}

/** Instant → 'DD/MM/YYYY HH:MM'. */
export function formatDateTime(isoDateTime: string | null | undefined, timeZone: string): string {
  if (!isoDateTime) return ''
  const { date, time } = zonedParts(isoDateTime, timeZone)
  return `${formatDate(date)} ${time}`
}

const numberFormat = (fractionDigits?: number) =>
  new Intl.NumberFormat('pt-PT', {
    minimumFractionDigits: fractionDigits ?? 0,
    maximumFractionDigits: fractionDigits ?? 3,
    useGrouping: true,
  })

/** Weights keep their source precision: 4215.5 → '4 215,5 kg'. */
export function formatKg(kg: number | null | undefined): string {
  if (kg === null || kg === undefined) return ''
  return `${numberFormat().format(kg)} kg`
}

export function formatHectares(ha: number | null | undefined): string {
  if (ha === null || ha === undefined) return ''
  return `${numberFormat().format(ha)} ha`
}

export function formatPercent(pct: number | null | undefined): string {
  if (pct === null || pct === undefined) return ''
  return `${numberFormat(2).format(pct)} %`
}

export function formatEur(amount: number | null | undefined): string {
  if (amount === null || amount === undefined) return ''
  return `${numberFormat(2).format(amount)} €`
}

/**
 * Parses user input into a number; null when empty or invalid. A comma is the decimal separator
 * ('4 215,50'). Without a comma, a single dot is read as the decimal point, because some phone
 * keypads only offer '.'; several dots are thousands separators ('1.234.567').
 */
export function parseDecimal(input: string): number | null {
  const compact = input.replace(/\s/g, '')
  if (compact === '') return null
  const dots = (compact.match(/\./g) ?? []).length
  const normalised = compact.includes(',') || dots > 1 ? compact.replace(/\./g, '').replace(',', '.') : compact
  const value = Number(normalised)
  return Number.isFinite(value) ? value : null
}
