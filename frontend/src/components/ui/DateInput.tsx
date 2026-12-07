import type { ComponentProps } from 'react'
import { controlClasses, useFieldControl } from './fieldControl'

type DateInputProps = Omit<ComponentProps<'input'>, 'type' | 'value' | 'onChange'> & {
  /** 'YYYY-MM-DD', or '' when not set. `min` and `max` use the same format. */
  value: string
  onChange: (value: string) => void
}

/** Native date picker, so phones open their own calendar. */
export function DateInput({
  value,
  onChange,
  className = '',
  id,
  'aria-describedby': describedBy,
  'aria-invalid': ariaInvalid,
  'aria-required': ariaRequired,
  ...rest
}: DateInputProps) {
  const { invalid, a11y } = useFieldControl({ id, 'aria-describedby': describedBy, 'aria-invalid': ariaInvalid, 'aria-required': ariaRequired })
  return (
    <input
      type="date"
      value={value}
      onChange={(event) => onChange(event.target.value)}
      className={`${controlClasses(invalid)} tabular ${className}`}
      {...a11y}
      {...rest}
    />
  )
}
