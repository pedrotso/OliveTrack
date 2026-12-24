import { useId, type ReactNode } from 'react'
import { AlertTriangle } from 'lucide-react'
import { FieldContext } from './fieldControl'

interface FieldProps {
  label: string
  hint?: ReactNode
  /** Says what to fix, e.g. "Arrival must be after departure (07:15)." Shown only while set. */
  error?: string | null
  required?: boolean
  /**
   * Set for controls that are not a single labelable element (Segmented, Checkbox): the label is then
   * plain text whose id the control references, instead of a <label for>.
   */
  group?: boolean
  /** Id for the control; generated when omitted. */
  id?: string
  className?: string
  children: ReactNode
}

/** Label always visible above the control, then hint and error. The control inside picks up the wiring. */
export function Field({ label, hint, error, required = false, group = false, id, className = '', children }: FieldProps) {
  const autoId = useId()
  const controlId = id ?? `${autoId}-control`
  const labelId = `${autoId}-label`
  const hintId = hint ? `${autoId}-hint` : undefined
  const errorId = error ? `${autoId}-error` : undefined
  const describedBy = [hintId, errorId].filter(Boolean).join(' ') || undefined

  const labelContent = (
    <>
      {label}
      {required && <span className="font-normal text-muted"> (required)</span>}
    </>
  )

  return (
    <FieldContext value={{ controlId, labelId, describedBy, invalid: Boolean(error), required }}>
      <div className={`flex w-full min-w-0 flex-col gap-1.5 ${className}`}>
        {group ? (
          <span id={labelId} className="text-small font-bold">
            {labelContent}
          </span>
        ) : (
          <label id={labelId} htmlFor={controlId} className="text-small font-bold">
            {labelContent}
          </label>
        )}
        {children}
        {hint && (
          <span id={hintId} className="text-small text-muted">
            {hint}
          </span>
        )}
        {error && (
          <span id={errorId} role="alert" className="flex items-start gap-1.5 text-small font-bold text-err">
            <AlertTriangle aria-hidden="true" className="mt-0.5 size-[18px] shrink-0" />
            {error}
          </span>
        )}
      </div>
    </FieldContext>
  )
}
