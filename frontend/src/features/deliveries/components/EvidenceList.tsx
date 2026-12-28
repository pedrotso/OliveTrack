import { useState } from 'react'
import { FileText, Image, Trash2 } from 'lucide-react'
import { IconButton } from '../../../components/ui/Button'
import { Card } from '../../../components/ui/Card'
import { ListRow } from '../../../components/ui/ListRow'
import { useToast } from '../../../components/ui/toastContext'
import { useSaveRecord } from '../../../data/hooks'
import { useSession } from '../../../data/session'
import type { EvidenceFile, ID } from '../../../mocks/types'
import { formatBytes } from '../lib/deliveryData'
import { EvidenceViewer } from './EvidenceViewer'
import { UploadStateLabel } from './UploadStateLabel'

interface EvidenceListProps {
  files: EvidenceFile[]
  /** Whether the user may retry a failed or pending upload. */
  canRetry?: boolean
  /** In forms: unlinks a file from the record (the file itself is kept). */
  onRemove?: (id: ID) => void
}

/** Evidence files with name, size and upload state; a tap opens the full-screen viewer. */
export function EvidenceList({ files, canRetry = false, onRemove }: EvidenceListProps) {
  const [openId, setOpenId] = useState<ID | null>(null)
  const save = useSaveRecord('files')
  const { online } = useSession()
  const { showToast } = useToast()
  const open = files.find((f) => f.id === openId) ?? null

  function retry(file: EvidenceFile) {
    save.mutate(file, {
      onSuccess: (stored) =>
        showToast(stored.upload === 'uploaded' ? `${stored.fileName} uploaded` : `Still offline. ${stored.fileName} will upload when you are online.`),
      onError: () => showToast(`Couldn't upload ${file.fileName}. Try again.`),
    })
  }

  return (
    <>
      <Card flush>
        <ul className="divide-y divide-line">
          {files.map((file) => {
            const Icon = file.kind === 'pdf' ? FileText : Image
            const row = (
              <ListRow
                onClick={() => setOpenId(file.id)}
                leading={<Icon aria-hidden="true" className="size-6 shrink-0 text-olival-600" />}
                title={<span className="break-all">{file.fileName}</span>}
                meta={
                  <span className="flex flex-col gap-0.5">
                    <span>
                      {file.kind === 'pdf' ? 'PDF' : 'Image'} · {formatBytes(file.sizeBytes)}
                    </span>
                    <UploadStateLabel state={file.upload} short />
                  </span>
                }
              />
            )
            return (
              <li key={file.id} className={onRemove ? 'flex items-center pr-1' : undefined}>
                {onRemove ? <div className="min-w-0 flex-1">{row}</div> : row}
                {onRemove && <IconButton icon={Trash2} label={`Remove ${file.fileName}`} onClick={() => onRemove(file.id)} />}
              </li>
            )
          })}
        </ul>
      </Card>
      <EvidenceViewer
        file={open}
        onClose={() => setOpenId(null)}
        onRetry={canRetry ? retry : undefined}
        retrying={save.isPending}
      />
      {!online && files.some((f) => f.upload !== 'uploaded') && (
        <p className="text-caption text-muted">Files waiting to upload are sent when the phone is back online.</p>
      )}
    </>
  )
}
