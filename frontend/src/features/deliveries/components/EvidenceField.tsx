import { useId, useRef, useState } from 'react'
import { Lock, Paperclip } from 'lucide-react'
import { Button } from '../../../components/ui/Button'
import { Field } from '../../../components/ui/Field'
import { useSession } from '../../../data/session'
import type { EvidenceFile, ID } from '../../../mocks/types'
import { newId } from '../../../lib/ids'
import { checkEvidence } from '../lib/deliveryData'
import { EvidenceList } from './EvidenceList'

interface EvidenceFieldProps {
  /** Files linked to the record, including ones picked in this form and not saved yet. */
  value: EvidenceFile[]
  onChange: (files: EvidenceFile[]) => void
  /** True for files picked in this form and not stored yet. */
  isNew: (id: ID) => boolean
  /** False when the user may not open stored files (complete tickets need financial.view). */
  canView?: boolean
  disabled?: boolean
}

/** PDF/JPG/PNG evidence up to 10 MB (BR-044), picked with the phone's file chooser or camera. */
export function EvidenceField({ value, onChange, isNew, canView = true, disabled = false }: EvidenceFieldProps) {
  const inputRef = useRef<HTMLInputElement>(null)
  const inputId = useId()
  const { workspace } = useSession()
  const [error, setError] = useState<string | null>(null)

  const visible = canView ? value : value.filter((f) => isNew(f.id))
  const hiddenCount = value.length - visible.length

  function pick(list: FileList | null) {
    if (!list || list.length === 0) return
    const added: EvidenceFile[] = []
    const errors: string[] = []
    for (const file of Array.from(list)) {
      const checked = checkEvidence(file)
      if ('error' in checked) {
        errors.push(checked.error)
        continue
      }
      added.push({
        id: newId(),
        workspaceId: workspace.id,
        kind: checked.mimeType === 'application/pdf' ? 'pdf' : 'image',
        fileName: file.name,
        mimeType: checked.mimeType,
        sizeBytes: file.size,
        url: URL.createObjectURL(file),
        upload: 'pending',
      })
    }
    setError(errors.length ? errors.join(' ') : null)
    if (added.length) onChange([...value, ...added])
    if (inputRef.current) inputRef.current.value = ''
  }

  return (
    <Field label="Evidence" hint="Optional. PDF, JPG or PNG, up to 10 MB each." error={error} group>
      {hiddenCount > 0 && (
        <p className="flex items-start gap-2 text-small text-muted">
          <Lock aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
          {hiddenCount === 1 ? '1 file is attached. Opening it' : `${hiddenCount} files are attached. Opening them`} needs permission to see
          financial data.
        </p>
      )}
      {visible.length > 0 && (
        <EvidenceList files={visible} onRemove={disabled ? undefined : (id) => onChange(value.filter((f) => f.id !== id))} />
      )}
      {!disabled && (
        <>
          <input
            ref={inputRef}
            id={inputId}
            type="file"
            accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png"
            multiple
            tabIndex={-1}
            aria-hidden="true"
            className="sr-only"
            onChange={(event) => pick(event.target.files)}
          />
          <Button variant="secondary" icon={Paperclip} className="self-start" onClick={() => inputRef.current?.click()}>
            Attach file
          </Button>
        </>
      )}
    </Field>
  )
}
