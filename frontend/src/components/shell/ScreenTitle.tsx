import type { ReactNode } from 'react'

interface ScreenTitleProps {
  title: ReactNode
  /** Small line above the title, e.g. "Monday 14/12/2026". */
  context?: ReactNode
  /** 1 on tab screens (the default); 2 under a PageHeader, whose title is already the h1. */
  level?: 1 | 2
  /** Optional element after the title, e.g. a status badge or a small action. */
  aside?: ReactNode
}

/** Large display-font title at the top of a screen's content. */
export default function ScreenTitle({ title, context, level = 1, aside }: ScreenTitleProps) {
  const Heading = level === 1 ? 'h1' : 'h2'
  return (
    <div className="flex items-end justify-between gap-3">
      <div className="min-w-0">
        {context && <p className="text-small text-muted">{context}</p>}
        <Heading className="mt-0.5 font-display text-title font-bold break-words">{title}</Heading>
      </div>
      {aside && <div className="shrink-0">{aside}</div>}
    </div>
  )
}
