import { AlertTriangle, Check, RefreshCw, Smartphone, type LucideIcon } from 'lucide-react'
import type { SyncState } from '../../mocks/types'

export const syncStyles: Record<SyncState, { icon: LucideIcon; label: string; className: string }> = {
  local: { icon: Smartphone, label: 'Saved on this phone', className: 'border-dashed border-warn bg-warn-bg text-warn' },
  sending: { icon: RefreshCw, label: 'Sending', className: 'border-dashed border-info bg-info-bg text-info' },
  accepted: { icon: Check, label: 'Accepted', className: 'border-solid border-ok bg-ok-bg text-ok' },
  review: { icon: AlertTriangle, label: 'Needs review', className: 'border-solid border-err bg-err-bg text-err' },
}

export const syncLabels: Record<SyncState, string> = {
  local: syncStyles.local.label,
  sending: syncStyles.sending.label,
  accepted: syncStyles.accepted.label,
  review: syncStyles.review.label,
}

/** Border style for a record card in each sync state. */
export const syncRecordBorder: Record<SyncState, string> = {
  local: 'border-dashed border-warn',
  sending: 'border-dashed border-info',
  accepted: 'border-solid border-line',
  review: 'border-solid border-err',
}
