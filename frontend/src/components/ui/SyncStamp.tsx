import type { SyncState } from '../../mocks/types'
import { syncStyles as styles } from './syncStyles'

/**
 * Synchronisation stamp: dashed outline while the record exists only on the device, solid once the
 * server answered. Shape, icon and text carry the meaning, never colour alone (USA-03, USA-07).
 * Pass `label` to override the text, e.g. "3 to send".
 */
export function SyncStamp({ state, label, className = '' }: { state: SyncState; label?: string; className?: string }) {
  const { icon: Icon, label: defaultLabel, className: stateClass } = styles[state]
  return (
    <span
      className={`inline-flex max-w-full items-center gap-1.5 rounded-full border-2 py-0.5 pr-2.5 pl-2 text-caption font-bold ${stateClass} ${className}`}
    >
      <Icon aria-hidden="true" className="size-[15px] shrink-0" />
      {label ?? defaultLabel}
    </span>
  )
}
