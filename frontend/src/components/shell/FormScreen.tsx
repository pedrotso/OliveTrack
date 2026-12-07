import type { FormEventHandler, ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import { X } from 'lucide-react'
import { IconButton } from '../ui/Button'
import OfflineBar from './OfflineBar'
import { DockPlacementContext, useHideChrome } from './shellContext'

interface FormScreenProps {
  title: string
  /** Where the close button goes. */
  closeTo: string
  closeLabel?: string
  /** Replaces the navigation to `closeTo`, e.g. to confirm discarding unsaved changes first. */
  onClose?: () => void
  /** When given, the whole screen is a <form>, so a submit button in the footer submits it. */
  onSubmit?: FormEventHandler<HTMLFormElement>
  noValidate?: boolean
  /** Usually <ActionDock split>Cancel + Save</ActionDock>; stays visible at the bottom. */
  footer?: ReactNode
  children: ReactNode
}

/**
 * Full-screen layout for every create and edit page: close button and title on top, scrolling fields,
 * actions always visible at the bottom. Covers the shell and hides its app bar and navigation.
 */
export default function FormScreen({ title, closeTo, closeLabel = 'Close', onClose, onSubmit, noValidate, footer, children }: FormScreenProps) {
  const navigate = useNavigate()
  useHideChrome('appBar')
  useHideChrome('offlineBar')
  useHideChrome('bottomNav')

  const body = (
    <>
      <header className="shrink-0 border-b border-line bg-surface pt-[calc(4px+env(safe-area-inset-top))] pr-[max(4px,env(safe-area-inset-right))] pb-1 pl-[max(4px,env(safe-area-inset-left))]">
        <div className="mx-auto flex max-w-lg items-center gap-1">
          <IconButton icon={X} label={closeLabel} onClick={onClose ?? (() => navigate(closeTo))} />
          <h1 className="min-w-0 flex-1 py-2 font-bold break-words">{title}</h1>
        </div>
      </header>
      <OfflineBar />
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
        <div className="mx-auto flex max-w-lg flex-col gap-3.5 px-3.5 py-3.5">{children}</div>
      </div>
      {footer && (
        <div className="shrink-0">
          <DockPlacementContext.Provider value="form">{footer}</DockPlacementContext.Provider>
        </div>
      )}
    </>
  )

  const className = 'fixed inset-0 z-40 flex flex-col bg-pedra'
  return onSubmit ? (
    <form onSubmit={onSubmit} noValidate={noValidate} className={className}>
      {body}
    </form>
  ) : (
    <div className={className}>{body}</div>
  )
}
