import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Check, type LucideIcon } from 'lucide-react'
import { ToastContext, type ToastApi, type ToastOptions } from './toastContext'

interface ToastItem {
  id: number
  message: string
  icon: LucideIcon
  duration: number
}

const MAX_VISIBLE = 3

function Toast({ toast, onDone }: { toast: ToastItem; onDone: (id: number) => void }) {
  const { id, message, icon: Icon, duration } = toast
  useEffect(() => {
    const timer = window.setTimeout(() => onDone(id), duration)
    return () => window.clearTimeout(timer)
  }, [id, duration, onDone])

  return (
    <div className="pointer-events-auto flex w-full max-w-[420px] items-center gap-2.5 rounded-control bg-ink px-3.5 py-3 text-small text-white shadow-lg transition-[opacity,translate] duration-200 starting:translate-y-2 starting:opacity-0 motion-reduce:transition-none">
      <Icon aria-hidden="true" className="size-5 shrink-0 text-azeite-500" />
      <p className="min-w-0 break-words">{message}</p>
    </div>
  )
}

/**
 * Short, non-blocking confirmations ("Trip 3 saved on this phone."). Mount once around the app; toasts stack
 * above the bottom navigation and disappear after about 5 seconds. Never put the only copy of important
 * information or an action in a toast.
 */
export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([])
  const nextId = useRef(1)

  const dismissToast = useCallback((id: number) => {
    setToasts((current) => current.filter((t) => t.id !== id))
  }, [])

  const showToast = useCallback((message: string, { icon = Check, duration = 5000 }: ToastOptions = {}) => {
    const id = nextId.current++
    setToasts((current) => [...current, { id, message, icon, duration }].slice(-MAX_VISIBLE))
    return id
  }, [])

  const api = useMemo<ToastApi>(() => ({ showToast, dismissToast }), [showToast, dismissToast])

  return (
    <ToastContext.Provider value={api}>
      {children}
      {/* The live region exists before any toast, so screen readers announce each new one. */}
      <div
        role="status"
        aria-live="polite"
        className="pointer-events-none fixed inset-x-0 bottom-[calc(88px+env(safe-area-inset-bottom))] z-50 flex flex-col items-center gap-2 px-4"
      >
        {toasts.map((toast) => (
          <Toast key={toast.id} toast={toast} onDone={dismissToast} />
        ))}
      </div>
    </ToastContext.Provider>
  )
}
