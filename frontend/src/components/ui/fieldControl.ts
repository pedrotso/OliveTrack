import { createContext, useContext, type AriaAttributes } from 'react'

// Wiring between <Field> and the control inside it: the control takes the field's id, its hint and error
// as description, and its error as aria-invalid. Props passed to the control directly win.
export interface FieldContextValue {
  controlId: string
  labelId: string
  describedBy?: string
  invalid: boolean
  required: boolean
}

export const FieldContext = createContext<FieldContextValue | null>(null)

export function useFieldContext(): FieldContextValue | null {
  return useContext(FieldContext)
}

interface OwnA11yProps {
  id?: string
  'aria-describedby'?: string
  'aria-invalid'?: AriaAttributes['aria-invalid']
  'aria-required'?: AriaAttributes['aria-required']
}

export function useFieldControl(own: OwnA11yProps) {
  const field = useContext(FieldContext)
  const ownInvalid = own['aria-invalid']
  const invalid = ownInvalid === undefined ? (field?.invalid ?? false) : ownInvalid === true || ownInvalid === 'true'
  const describedBy = [field?.describedBy, own['aria-describedby']].filter(Boolean).join(' ') || undefined
  return {
    invalid,
    a11y: {
      id: own.id ?? field?.controlId,
      'aria-describedby': describedBy,
      'aria-invalid': invalid || undefined,
      // aria-required, not `required`, so the browser never shows its own validation bubbles.
      'aria-required': own['aria-required'] ?? (field?.required || undefined),
    },
  }
}

/** Box shared by text-like controls (input, select, textarea). `muted` greys the text, e.g. a select placeholder. */
export function controlClasses(invalid: boolean, muted = false): string {
  return (
    'block w-full min-h-[52px] rounded-control border-2 px-3.5 font-body text-body placeholder:text-muted ' +
    'disabled:cursor-not-allowed disabled:border-line disabled:bg-disabled disabled:text-disabled-ink ' +
    (muted ? 'text-muted ' : 'text-ink ') +
    (invalid ? 'border-err bg-err-bg/40' : 'border-field bg-surface')
  )
}
