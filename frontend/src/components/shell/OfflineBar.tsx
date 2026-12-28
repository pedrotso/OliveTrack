import { CloudOff } from 'lucide-react'
import { useSession } from '../../data/session'

/**
 * Dark bar under the app bar while the phone is offline. The live region stays mounted so screen
 * readers announce the change; `show` overrides the session state (component catalogue).
 */
export default function OfflineBar({ show }: { show?: boolean }) {
  const { online } = useSession()
  const visible = show ?? !online
  return (
    <div role="status">
      {visible && (
        <p className="flex items-center gap-2 bg-ink px-3.5 py-2 text-[14px] leading-5 text-white">
          <CloudOff aria-hidden="true" className="size-[18px] shrink-0 text-azeite-500" />
          Offline. Your entries are kept on this phone.
        </p>
      )}
    </div>
  )
}
