import { useEffect, useId, useRef, type SyntheticEvent } from 'react'
import { CloudUpload, ExternalLink, X } from 'lucide-react'
import { Button, IconButton } from '../../../components/ui/Button'
import { buttonClasses } from '../../../components/ui/buttonStyles'
import type { EvidenceFile } from '../../../mocks/types'
import { formatBytes } from '../lib/deliveryData'
import { UploadStateLabel } from './UploadStateLabel'

interface EvidenceViewerProps {
  /** The file to show; null keeps the viewer closed. */
  file: EvidenceFile | null
  onClose: () => void
  /** Offered for a failed or pending upload when given. */
  onRetry?: (file: EvidenceFile) => void
  retrying?: boolean
}

/**
 * Full-screen viewer for a PDF or photo of a ticket, analysis or statement. PDFs open in an <object>;
 * phones that cannot show a PDF inline get the "Open PDF" link, which is always offered too.
 */
export function EvidenceViewer({ file, onClose, onRetry, retrying = false }: EvidenceViewerProps) {
  const dialogRef = useRef<HTMLDialogElement>(null)
  const openerRef = useRef<HTMLElement | null>(null)
  const titleId = useId()
  const open = file !== null

  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return
    if (open && !dialog.open) {
      openerRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null
      dialog.showModal()
    } else if (!open && dialog.open) {
      dialog.close()
    }
  }, [open])

  function handleCancel(event: SyntheticEvent<HTMLDialogElement>) {
    event.preventDefault()
    onClose()
  }

  function handleClose() {
    const opener = openerRef.current
    openerRef.current = null
    if (opener?.isConnected) opener.focus()
  }

  const isPdf = file?.kind === 'pdf'

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      onCancel={handleCancel}
      onClose={handleClose}
      className="m-0 h-dvh max-h-none w-full max-w-none border-0 bg-pedra p-0 text-ink backdrop:bg-ink/60"
    >
      {file && (
        <div className="flex h-full flex-col">
          <header className="flex shrink-0 items-center gap-1 border-b border-line bg-surface pt-[calc(4px+env(safe-area-inset-top))] pr-[max(4px,env(safe-area-inset-right))] pb-1 pl-[max(4px,env(safe-area-inset-left))]">
            <IconButton icon={X} label="Close file" onClick={onClose} data-autofocus />
            <div className="min-w-0 flex-1 py-1">
              <h2 id={titleId} className="font-bold break-all">
                {file.fileName}
              </h2>
              <p className="text-caption text-muted">
                {isPdf ? 'PDF' : file.mimeType === 'image/png' ? 'PNG image' : 'JPG image'} · {formatBytes(file.sizeBytes)}
              </p>
            </div>
          </header>

          <div className="min-h-0 flex-1 overflow-auto bg-ink/10">
            {!file.url ? (
              <p className="p-4 text-small text-muted">This file is not available on this phone yet.</p>
            ) : isPdf ? (
              <object data={file.url} type="application/pdf" aria-label={file.fileName} className="block h-full w-full">
                <div className="flex flex-col items-start gap-3 p-4">
                  <p className="text-small">This phone can't show the PDF here.</p>
                  <a href={file.url} target="_blank" rel="noreferrer" className={buttonClasses({ variant: 'secondary' })}>
                    <ExternalLink aria-hidden="true" className="size-5" />
                    Open PDF
                  </a>
                </div>
              </object>
            ) : (
              <img src={file.url} alt={`Photo: ${file.fileName}`} className="mx-auto block h-auto max-w-full" />
            )}
          </div>

          <footer className="flex shrink-0 flex-col gap-2 border-t border-line bg-surface px-3.5 pt-2.5 pb-[calc(12px+env(safe-area-inset-bottom))]">
            <UploadStateLabel state={file.upload} />
            <div className="flex flex-wrap gap-2">
              {file.upload !== 'uploaded' && onRetry && (
                <Button variant="secondary" icon={CloudUpload} loading={retrying} onClick={() => onRetry(file)}>
                  Try upload again
                </Button>
              )}
              {isPdf && file.url && (
                <a href={file.url} target="_blank" rel="noreferrer" className={buttonClasses({ variant: 'tertiary' })}>
                  <ExternalLink aria-hidden="true" className="size-5" />
                  Open PDF in a new tab
                </a>
              )}
            </div>
          </footer>
        </div>
      )}
    </dialog>
  )
}
