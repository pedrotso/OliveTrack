import type { ReactNode } from 'react'
import { Link, type To } from 'react-router-dom'
import { ChevronRight } from 'lucide-react'

interface ListRowProps {
  title: ReactNode
  meta?: ReactNode
  /** Avatar or icon. */
  leading?: ReactNode
  /** Tag or value. Defaults to a chevron when the row is a link. */
  trailing?: ReactNode
  /** Makes the whole row one link. */
  to?: To
  /** Makes the whole row one button (ignored when `to` is set). */
  onClick?: () => void
  className?: string
}

/**
 * Tappable row, at least 56 px tall. Group rows in a `<ul>` inside a `Card flush` with
 * `divide-y divide-line`. A row that is a link or a button must not contain other controls.
 */
export function ListRow({ title, meta, leading, trailing, to, onClick, className = '' }: ListRowProps) {
  const interactive = to !== undefined || onClick !== undefined
  const end = trailing ?? (to !== undefined && <ChevronRight aria-hidden="true" className="size-5 shrink-0 text-muted" />)
  // Wraps the trailing slot under the title when the screen is very narrow or zoomed.
  const classes = `flex min-h-14 w-full flex-wrap items-center gap-x-3 gap-y-1.5 px-3 py-2 text-left text-ink ${
    interactive ? 'hover:bg-pedra active:bg-pedra' : ''
  } ${className}`
  const content = (
    <>
      {leading}
      <span className="flex min-w-24 flex-1 flex-col">
        <span className="font-bold leading-tight break-words">{title}</span>
        {meta && <span className="text-caption text-muted break-words">{meta}</span>}
      </span>
      {end && <span className="ml-auto flex max-w-full shrink-0">{end}</span>}
    </>
  )
  if (to !== undefined) {
    return (
      <Link to={to} className={`${classes} no-underline`}>
        {content}
      </Link>
    )
  }
  if (onClick) {
    return (
      <button type="button" onClick={onClick} className={classes}>
        {content}
      </button>
    )
  }
  return <div className={classes}>{content}</div>
}
