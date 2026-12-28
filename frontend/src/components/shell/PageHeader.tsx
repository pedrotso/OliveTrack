import type { ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { useNavigate } from 'react-router-dom'
import { ArrowLeft } from 'lucide-react'
import { IconButton } from '../ui/Button'
import { useHideAppBar, useShellControls } from './shellContext'

interface PageHeaderProps {
  title: string
  /** Where Back goes. Without it, Back returns to the previous screen (or Today on a fresh tab). */
  backTo?: string
  backLabel?: string
  /** Trailing icon buttons, e.g. <IconButton icon={Pencil} label="Edit campaign" />. */
  actions?: ReactNode
}

/**
 * Header of a detail screen: replaces the app bar while the page is mounted. Inside WorkspaceLayout it
 * renders into the shell's sticky top area (above the offline bar); elsewhere it renders in place.
 */
export default function PageHeader({ title, backTo, backLabel = 'Back', actions }: PageHeaderProps) {
  const navigate = useNavigate()
  const shell = useShellControls()
  useHideAppBar()

  const goBack = () => {
    if (backTo) navigate(backTo)
    // React Router keeps its own history index; 0 means this tab opened on this screen.
    else if ((window.history.state as { idx?: number } | null)?.idx) navigate(-1)
    else navigate('/app')
  }

  const header = (
    <header className="border-b border-line bg-surface pt-[calc(4px+env(safe-area-inset-top))] pr-[max(4px,env(safe-area-inset-right))] pb-1 pl-[max(4px,env(safe-area-inset-left))]">
      <div className="mx-auto flex max-w-lg items-center gap-1">
        <IconButton icon={ArrowLeft} label={backLabel} onClick={goBack} />
        <h1 className="min-w-0 flex-1 py-2 font-bold break-words">{title}</h1>
        {actions && <div className="flex shrink-0 items-center gap-1">{actions}</div>}
      </div>
    </header>
  )

  if (!shell) return header
  return shell.headerSlot ? createPortal(header, shell.headerSlot) : null
}
