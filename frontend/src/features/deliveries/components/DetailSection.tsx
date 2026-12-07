import type { ReactNode } from 'react'
import { SyncStamp } from '../../../components/ui/SyncStamp'
import { syncRecordBorder } from '../../../components/ui/syncStyles'
import type { SyncState } from '../../../mocks/types'

interface DetailSectionProps {
  title: string
  /** Sync state of the record shown in the section, if it is one. */
  sync?: SyncState
  /** Usually a link to add or open the record. */
  action?: ReactNode
  children: ReactNode
}

/** One block of the delivery detail: heading, its own sync stamp, content and a link. */
export function DetailSection({ title, sync, action, children }: DetailSectionProps) {
  return (
    <section
      aria-label={title}
      className={`flex flex-col gap-2.5 rounded-card border-2 bg-surface px-4 py-3.5 ${sync ? syncRecordBorder[sync] : 'border-line'}`}
    >
      <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1.5">
        <h2 className="font-display text-[19px] leading-tight font-bold">{title}</h2>
        {sync && <SyncStamp state={sync} />}
      </div>
      {children}
      {action && <div className="flex flex-wrap gap-2">{action}</div>}
    </section>
  )
}

/** "Not yet received" and similar: unknown is text, never 0. */
export function Missing({ children }: { children: ReactNode }) {
  return <p className="text-muted">{children}</p>
}
