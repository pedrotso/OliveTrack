import type { ReactNode } from 'react'

export interface KeyValueItem {
  label: string
  value: ReactNode
}

/**
 * Two-column definition grid (one column when the screen is very narrow or zoomed). Write unknown values
 * as text ("Not closed", "Not yet known"), never as 0 or an empty cell.
 */
export function KeyValueList({ items, className = '' }: { items: KeyValueItem[]; className?: string }) {
  return (
    <dl className={`grid grid-cols-1 gap-px overflow-hidden rounded-card border border-line bg-line min-[300px]:grid-cols-2 ${className}`}>
      {items.map(({ label, value }) => (
        <div key={label} className="bg-surface px-3 py-2.5 min-[300px]:last:odd:col-span-2">
          <dt className="text-caption text-muted">{label}</dt>
          <dd className="font-bold break-words">{value}</dd>
        </div>
      ))}
    </dl>
  )
}
