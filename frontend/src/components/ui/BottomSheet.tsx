import { useEffect, useId, useRef, type MouseEvent, type ReactNode, type SyntheticEvent } from 'react'

interface BottomSheetProps {
  open: boolean
  /** Called on Escape, on a tap outside the sheet and by the browser's back gesture where it closes dialogs. */
  onClose: () => void
  title: string
  description?: ReactNode
  children?: ReactNode
}

/**
 * Modal sheet from the bottom, within thumb reach, for quick choices and confirmations. Built on the native
 * `<dialog>` with showModal(): focus stays inside, Escape closes it and focus returns to the opener.
 * Put `data-autofocus` on the element that should receive focus first (e.g. the safe choice).
 */
export function BottomSheet({ open, onClose, title, description, children }: BottomSheetProps) {
  const dialogRef = useRef<HTMLDialogElement>(null)
  const openerRef = useRef<HTMLElement | null>(null)
  const openRef = useRef(open)
  const titleId = useId()
  const descriptionId = useId()

  useEffect(() => {
    openRef.current = open
    const dialog = dialogRef.current
    if (!dialog) return
    if (open && !dialog.open) {
      openerRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null
      dialog.showModal()
      dialog.querySelector<HTMLElement>('[data-autofocus]')?.focus()
    } else if (!open && dialog.open) {
      dialog.close()
    }
  }, [open])

  // Closing for any reason gives focus back to whatever opened the sheet.
  function handleNativeClose() {
    const opener = openerRef.current
    openerRef.current = null
    if (opener?.isConnected) opener.focus()
    if (openRef.current) onClose()
  }

  // Keep the parent in control: Escape asks to close instead of closing behind its back.
  function handleCancel(event: SyntheticEvent<HTMLDialogElement>) {
    event.preventDefault()
    onClose()
  }

  // A click whose target is the <dialog> itself landed on the backdrop: the content fills the dialog box.
  function handleClick(event: MouseEvent<HTMLDialogElement>) {
    if (event.target === event.currentTarget) onClose()
  }

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      aria-describedby={description ? descriptionId : undefined}
      onCancel={handleCancel}
      onClose={handleNativeClose}
      onClick={handleClick}
      className="inset-x-0 top-auto bottom-0 mx-auto mt-auto mb-0 w-full max-w-lg border-0 bg-transparent p-0 text-ink backdrop:bg-ink/45 open:translate-y-0 transition-transform duration-200 ease-out starting:open:translate-y-full motion-reduce:transition-none"
    >
      <div className="max-h-[85dvh] overflow-y-auto overscroll-contain rounded-t-sheet bg-surface px-4 pt-2.5 pb-[max(18px,env(safe-area-inset-bottom))]">
        <div aria-hidden="true" className="mx-auto mb-3 h-[5px] w-10 rounded-full bg-line" />
        <h2 id={titleId} className="font-display text-section font-bold">
          {title}
        </h2>
        {description && (
          <p id={descriptionId} className="mt-1 text-small text-muted">
            {description}
          </p>
        )}
        {children && <div className="mt-4">{children}</div>}
      </div>
    </dialog>
  )
}
