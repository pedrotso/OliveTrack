const numberFormat = new Intl.NumberFormat('pt-PT', { maximumFractionDigits: 3, useGrouping: true })

interface StatProps {
  /** A number is formatted with a decimal comma and space grouping (58310 → "58 310"). Null means unknown. */
  value: number | string | null
  /** What the number counts: "kg assigned". */
  caption: string
  /** 'harvest' colours kilograms and deliveries in azeitona. */
  tone?: 'default' | 'harvest'
  /** Shows "Not yet known" instead of a number. Unknown is never shown as 0. */
  unknown?: boolean
  className?: string
}

/** Number tile for totals. */
export function Stat({ value, caption, tone = 'default', unknown, className = '' }: StatProps) {
  const isUnknown = unknown ?? value === null
  return (
    <div className={`rounded-card border border-line bg-surface px-3 py-2.5 ${className}`}>
      {isUnknown ? (
        <p className="text-body text-muted">Not yet known</p>
      ) : (
        <p className={`font-display text-[26px] leading-tight font-bold tabular ${tone === 'harvest' ? 'text-azeitona-600' : 'text-ink'}`}>
          {typeof value === 'number' ? numberFormat.format(value) : value}
        </p>
      )}
      <p className="text-caption text-muted">{caption}</p>
    </div>
  )
}
