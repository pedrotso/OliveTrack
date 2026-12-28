import type { ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { useDockPlacement, useShellControls } from './shellContext'

interface ActionDockProps {
  /** One primary action (full width), or with `split` a secondary + primary pair. */
  children: ReactNode
  /** Two buttons: the first sized to its content, the second fills the rest (grid auto / 1fr). */
  split?: boolean
}

/**
 * The screen's primary action in the thumb zone. On tab and detail screens it is fixed just above the
 * bottom navigation and fades out the content behind it; inside a FormScreen it is the sticky footer.
 * Render it once per screen, after the content; the shell reserves the space it needs.
 */
export default function ActionDock({ children, split = false }: ActionDockProps) {
  const placement = useDockPlacement()
  const shell = useShellControls()
  const grid = `mx-auto grid max-w-lg gap-2 ${split ? 'grid-cols-1 min-[220px]:grid-cols-[auto_minmax(0,1fr)]' : 'grid-cols-1'}`

  if (placement === 'form') {
    return (
      <div className="border-t border-line bg-surface px-3.5 pt-2.5 pb-[calc(12px+env(safe-area-inset-bottom))]">
        <div className={grid}>{children}</div>
      </div>
    )
  }

  const floating = (
    // Only the buttons take clicks; the transparent top of the fade lets taps reach the content.
    <div className="pointer-events-none bg-linear-to-t from-pedra from-70% to-pedra/0 px-3.5 pt-2.5 pb-3">
      <div className={`pointer-events-auto ${grid}`}>{children}</div>
    </div>
  )

  if (placement === 'inline') return floating
  if (shell) return shell.dockSlot ? createPortal(floating, shell.dockSlot) : null
  // Outside the workspace shell (no bottom navigation): pin it to the bottom of the screen.
  return <div className="pointer-events-none fixed inset-x-0 bottom-0 z-20 pb-[env(safe-area-inset-bottom)]">{floating}</div>
}
