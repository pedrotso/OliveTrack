import type { ReactNode } from 'react'
import { AlertTriangle, CircleAlert, CircleCheck, Info, type LucideIcon } from 'lucide-react'

export type AlertTone = 'info' | 'warn' | 'err' | 'ok'

const tones: Record<AlertTone, { icon: LucideIcon; className: string; titleClassName: string }> = {
  info: { icon: Info, className: 'border-info bg-info-bg', titleClassName: 'text-info' },
  warn: { icon: AlertTriangle, className: 'border-warn bg-warn-bg', titleClassName: 'text-warn' },
  err: { icon: CircleAlert, className: 'border-err bg-err-bg', titleClassName: 'text-err' },
  ok: { icon: CircleCheck, className: 'border-ok bg-ok-bg', titleClassName: 'text-ok' },
}

interface InlineAlertProps {
  tone: AlertTone
  /** Short bold line in the tone colour. */
  title?: ReactNode
  children?: ReactNode
  icon?: LucideIcon
  /** Pass 'alert' only for a message that appears after the user acted and needs immediate attention. */
  role?: 'alert' | 'status'
  className?: string
}

/** In-page message such as "Campaign is closed" or "Weight not yet known". Icon and text, never colour alone. */
export function InlineAlert({ tone, title, children, icon, role, className = '' }: InlineAlertProps) {
  const style = tones[tone]
  const Icon = icon ?? style.icon
  return (
    <div role={role} className={`flex gap-2.5 rounded-control border-2 px-3.5 py-3 text-small ${style.className} ${className}`}>
      <Icon aria-hidden="true" className={`mt-0.5 size-5 shrink-0 ${style.titleClassName}`} />
      <div className="min-w-0 break-words">
        {title && <p className={`font-bold ${style.titleClassName}`}>{title}</p>}
        {children && <div className="text-ink">{children}</div>}
      </div>
    </div>
  )
}
