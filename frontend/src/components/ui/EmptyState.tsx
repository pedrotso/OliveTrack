import type { ReactNode } from 'react'
import { Inbox, type LucideIcon } from 'lucide-react'

interface EmptyStateProps {
  title: string
  /** What to do next. */
  children?: ReactNode
  icon?: LucideIcon
  /** Usually one Button or ButtonLink. */
  action?: ReactNode
  /** Heading level that fits the page outline. Default h2. */
  headingLevel?: 'h2' | 'h3'
  className?: string
}

/** An empty list or day: says what is missing and what to do next. */
export function EmptyState({ title, children, icon: Icon = Inbox, action, headingLevel: Heading = 'h2', className = '' }: EmptyStateProps) {
  return (
    <div className={`flex flex-col items-center rounded-card border-2 border-dashed border-line bg-surface px-4 py-6 text-center ${className}`}>
      <Icon aria-hidden="true" className="size-9 text-olival-600" />
      <Heading className="mt-2 font-display text-[20px] leading-tight font-bold">{title}</Heading>
      {children && <p className="mt-1 text-small text-muted">{children}</p>}
      {action && <div className="mt-3.5">{action}</div>}
    </div>
  )
}
