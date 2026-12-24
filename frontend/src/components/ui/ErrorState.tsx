import type { ReactNode } from 'react'
import { CircleAlert, type LucideIcon } from 'lucide-react'

interface ErrorStateProps {
  /** What went wrong: "Couldn't load deliveries". */
  title: string
  /** Why, and what was kept: "Your entries on this phone are safe." */
  children?: ReactNode
  /** Usually a "Try again" Button. */
  action?: ReactNode
  icon?: LucideIcon
  headingLevel?: 'h2' | 'h3'
  className?: string
}

/** Replaces content that failed to load. Says what went wrong and offers a retry. */
export function ErrorState({ title, children, action, icon: Icon = CircleAlert, headingLevel: Heading = 'h2', className = '' }: ErrorStateProps) {
  return (
    <div role="alert" className={`flex flex-col items-center rounded-card border-2 border-err bg-surface px-4 py-6 text-center ${className}`}>
      <Icon aria-hidden="true" className="size-9 text-err" />
      <Heading className="mt-2 font-display text-[20px] leading-tight font-bold">{title}</Heading>
      {children && <p className="mt-1 text-small text-muted">{children}</p>}
      {action && <div className="mt-3.5">{action}</div>}
    </div>
  )
}
