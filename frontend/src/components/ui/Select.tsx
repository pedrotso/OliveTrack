import type { ComponentProps } from 'react'
import { ChevronDown } from 'lucide-react'
import { controlClasses, useFieldControl } from './fieldControl'

export interface SelectOption {
  value: string
  label: string
  disabled?: boolean
}

type SelectProps = Omit<ComponentProps<'select'>, 'value' | 'onChange' | 'children' | 'multiple'> & {
  options: SelectOption[]
  /** '' shows the placeholder. */
  value: string
  onChange: (value: string) => void
  /** First option, with value '', e.g. "Choose a destination". It cannot be picked back once a value is set. */
  placeholder?: string
}

/** Native select (the phone's own picker) styled like TextInput. Long or searchable lists belong in a bottom sheet. */
export function Select({
  options,
  value,
  onChange,
  placeholder,
  disabled,
  className = '',
  id,
  'aria-describedby': describedBy,
  'aria-invalid': ariaInvalid,
  'aria-required': ariaRequired,
  ...rest
}: SelectProps) {
  const { invalid, a11y } = useFieldControl({ id, 'aria-describedby': describedBy, 'aria-invalid': ariaInvalid, 'aria-required': ariaRequired })
  return (
    <div className={`relative w-full ${className}`}>
      <select
        value={value}
        onChange={(event) => onChange(event.target.value)}
        disabled={disabled}
        className={`${controlClasses(invalid, value === '')} cursor-pointer appearance-none truncate pr-12`}
        {...a11y}
        {...rest}
      >
        {placeholder !== undefined && (
          <option value="" disabled>
            {placeholder}
          </option>
        )}
        {options.map((option) => (
          <option key={option.value} value={option.value} disabled={option.disabled} className="text-ink">
            {option.label}
          </option>
        ))}
      </select>
      <ChevronDown
        aria-hidden="true"
        className={`pointer-events-none absolute top-1/2 right-3.5 size-6 -translate-y-1/2 ${disabled ? 'text-disabled-ink' : 'text-ink'}`}
      />
    </div>
  )
}
