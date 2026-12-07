import { AlertTriangle, CloudUpload, Check } from 'lucide-react'
import type { UploadState } from '../../../mocks/types'

const styles: Record<UploadState, { icon: typeof Check; text: string; className: string }> = {
  uploaded: { icon: Check, text: 'File uploaded', className: 'text-ok' },
  pending: { icon: CloudUpload, text: 'Waiting to upload. The file is kept on this phone until you are online.', className: 'text-warn' },
  failed: { icon: AlertTriangle, text: 'Upload failed. The file is still on this phone; try again.', className: 'text-err' },
}

/** File transfer state, kept apart from the record's own sync state (UC-16 A5). */
export function UploadStateLabel({ state, short = false }: { state: UploadState; short?: boolean }) {
  const { icon: Icon, text, className } = styles[state]
  const label = short ? { uploaded: 'Uploaded', pending: 'Waiting to upload', failed: 'Upload failed' }[state] : text
  return (
    <span className={`inline-flex items-start gap-1.5 text-small font-bold ${className}`}>
      <Icon aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
      {label}
    </span>
  )
}
