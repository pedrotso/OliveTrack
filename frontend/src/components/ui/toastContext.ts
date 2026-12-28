import { createContext, useContext } from 'react'
import type { LucideIcon } from 'lucide-react'

export interface ToastOptions {
  /** Defaults to a check mark. Use Smartphone for "saved on this phone", CloudOff for offline. */
  icon?: LucideIcon
  /** Milliseconds before it disappears. Default 5000. */
  duration?: number
}

export interface ToastApi {
  /** Shows a short confirmation above the bottom navigation and returns its id. */
  showToast: (message: string, options?: ToastOptions) => number
  dismissToast: (id: number) => void
}

export const ToastContext = createContext<ToastApi | null>(null)

/** Access the toasts of the nearest ToastProvider. */
export function useToast(): ToastApi {
  const api = useContext(ToastContext)
  if (!api) throw new Error('useToast must be used inside <ToastProvider>')
  return api
}
