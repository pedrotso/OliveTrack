import type { HTMLAttributes } from 'react'

type CardProps = HTMLAttributes<HTMLDivElement> & {
  /** No padding, clipped corners: for a list of ListRows that reach the card's edges. */
  flush?: boolean
}

/** Plain surface card. For records that synchronise, use RecordCard instead. */
export function Card({ flush = false, className = '', ...rest }: CardProps) {
  return <div className={`rounded-card border border-line bg-surface ${flush ? 'overflow-hidden' : 'p-4'} ${className}`} {...rest} />
}
