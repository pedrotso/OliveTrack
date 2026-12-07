import type { ReactNode } from 'react'
import { Link, type To } from 'react-router-dom'
import type { SyncState } from '../../mocks/types'
import { SyncStamp } from './SyncStamp'
import { syncRecordBorder } from './syncStyles'

interface RecordCardProps {
  sync: SyncState
  /** Overrides the stamp text. */
  syncLabel?: string
  /** Shown left of the sync stamp in the last row, e.g. the weight or the record title. */
  footer?: ReactNode
  /** When set, the whole card is one link. Do not put other controls inside it. */
  to?: To
  className?: string
  children?: ReactNode
}

/**
 * Card for a record that synchronises: dashed border while it only exists on this phone or is being sent,
 * solid once the server answered, with the SyncStamp always in the last row (USA-03).
 */
export function RecordCard({ sync, syncLabel, footer, to, className = '', children }: RecordCardProps) {
  const classes = `flex flex-col gap-2 rounded-card border-2 bg-surface px-4 py-3.5 ${syncRecordBorder[sync]} ${className}`
  const content = (
    <>
      {children}
      <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1.5">
        <div className="min-w-0">{footer}</div>
        <SyncStamp state={sync} label={syncLabel} />
      </div>
    </>
  )
  if (to === undefined) return <article className={classes}>{content}</article>
  return (
    <Link to={to} className={`${classes} text-ink no-underline hover:bg-pedra active:bg-pedra`}>
      {content}
    </Link>
  )
}
