// Display formats required by USA-06: DD/MM/YYYY, 24-hour times, decimal comma,
// two decimals for percentages and EUR, source precision for weights and areas.

const pad = (n: number) => String(n).padStart(2, '0')

/** 'YYYY-MM-DD' → 'DD/MM/YYYY'. Business dates are not shifted by time zone. */
export function formatDate(isoDate: string | null | undefined): string {
  if (!isoDate) return ''
  const [y, m, d] = isoDate.slice(0, 10).split('-')
  return `${d}/${m}/${y}`
}

/** Instant → 'HH:MM' in the device's time zone. */
export function formatTime(isoDateTime: string | null | undefined): string {
  if (!isoDateTime) return ''
  const date = new Date(isoDateTime)
  return `${pad(date.getHours())}:${pad(date.getMinutes())}`
}

/** Instant → 'DD/MM/YYYY HH:MM'. */
export function formatDateTime(isoDateTime: string | null | undefined): string {
  if (!isoDateTime) return ''
  const date = new Date(isoDateTime)
  return `${pad(date.getDate())}/${pad(date.getMonth() + 1)}/${date.getFullYear()} ${pad(date.getHours())}:${pad(date.getMinutes())}`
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
