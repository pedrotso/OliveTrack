import type { ComponentProps } from 'react'
import { controlClasses, useFieldControl } from './fieldControl'

type TimeInputProps = Omit<ComponentProps<'input'>, 'type' | 'value' | 'onChange'> & {
  /** 24-hour 'HH:MM', or '' when not set. */
  value: string
  onChange: (value: string) => void
}

/** Native time picker, so phones open their own time wheel. */
export function TimeInput({
  value,
  onChange,
  className = '',
  id,
  'aria-describedby': describedBy,
  'aria-invalid': ariaInvalid,
  'aria-required': ariaRequired,
  ...rest
}: TimeInputProps) {
  const { invalid, a11y } = useFieldControl({ id, 'aria-describedby': describedBy, 'aria-invalid': ariaInvalid, 'aria-required': ariaRequired })
  return (
    <input
      type="time"
      step={60}
      value={value}
      onChange={(event) => onChange(event.target.value)}
      className={`${controlClasses(invalid)} tabular ${className}`}
      {...a11y}
      {...rest}
    />
  )
}
