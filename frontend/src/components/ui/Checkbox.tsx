import type { ComponentProps, ReactNode } from 'react'
import { Check } from 'lucide-react'
import { useFieldControl } from './fieldControl'

type CheckboxProps = Omit<ComponentProps<'input'>, 'type' | 'checked' | 'onChange' | 'children'> & {
  checked: boolean
  onChange: (checked: boolean) => void
  /** The whole row is the label, so the touch target is the full width. */
  label: ReactNode
}

/** Real checkbox, visually hidden, drawn as a 26 px olive box with a tick. */
export function Checkbox({
  checked,
  onChange,
  label,
  disabled,
  className = '',
  id,
  'aria-describedby': describedBy,
  'aria-invalid': ariaInvalid,
  'aria-required': ariaRequired,
  ...rest
}: CheckboxProps) {
  const { invalid, a11y } = useFieldControl({ id, 'aria-describedby': describedBy, 'aria-invalid': ariaInvalid, 'aria-required': ariaRequired })
  const box = disabled
    ? checked
      ? 'border-disabled-ink bg-disabled-ink text-white'
      : 'border-line bg-disabled'
    : checked
      ? 'border-olival-600 bg-olival-600 text-white'
      : `${invalid ? 'border-err' : 'border-olival-600'} bg-surface`

  return (
    <label
      className={`relative flex min-h-12 w-full items-center gap-3 font-semibold select-none ${
        disabled ? 'cursor-not-allowed text-disabled-ink' : 'cursor-pointer'
      } ${className}`}
    >
      <input
        type="checkbox"
        checked={checked}
        disabled={disabled}
        onChange={(event) => onChange(event.target.checked)}
        className="peer sr-only"
        {...a11y}
        {...rest}
      />
      <span
        aria-hidden="true"
        className={`grid size-[26px] shrink-0 place-items-center rounded-[7px] border-2 peer-focus-visible:shadow-[0_0_0_2px_var(--color-ink),0_0_0_5px_var(--color-azeite-500)] ${box}`}
      >
        {checked && <Check className="size-[18px]" strokeWidth={3} />}
      </span>
      <span className="min-w-0">{label}</span>
    </label>
  )
}
