import { useId, useState, type ComponentProps } from 'react'
import { parseDecimal } from '../../lib/format'
import { controlClasses, useFieldControl } from './fieldControl'

type NumberInputProps = Omit<ComponentProps<'input'>, 'type' | 'value' | 'onChange' | 'inputMode'> & {
  /** null means "not filled in"; it is never turned into 0. */
  value: number | null
  onChange: (value: number | null) => void
  /** Suffix shown inside the field and read with it, e.g. "kg", "ha", "%", "€". */
  unit?: string
  /** Fixed decimals after leaving the field (2 for % and €). Without it the typed precision is kept. */
  decimals?: number
}

function display(value: number | null, decimals?: number): string {
  if (value === null || value === undefined) return ''
  return new Intl.NumberFormat('pt-PT', {
    minimumFractionDigits: decimals ?? 0,
    maximumFractionDigits: decimals ?? 6,
    useGrouping: true,
  }).format(value)
}

/**
 * Decimal-comma number field with the numeric keypad: '4 215,5' ↔ 4215.5. While focused it keeps the
 * text exactly as typed; on leaving it is rewritten in pt-PT form. Text that is not a number is kept
 * (and reported as null) so the user can fix it instead of losing it.
 */
export function NumberInput({
  value,
  onChange,
  unit,
  decimals,
  className = '',
  onBlur,
  id,
  'aria-describedby': describedBy,
  'aria-invalid': ariaInvalid,
  'aria-required': ariaRequired,
  ...rest
}: NumberInputProps) {
  const unitId = useId()
  const { invalid, a11y } = useFieldControl({
    id,
    'aria-describedby': [describedBy, unit ? unitId : undefined].filter(Boolean).join(' ') || undefined,
    'aria-invalid': ariaInvalid,
    'aria-required': ariaRequired,
  })
  const [text, setText] = useState(() => display(value, decimals))
  const [lastValue, setLastValue] = useState(value)

  // The value changed from outside (reset, loaded record): show it.
  if (value !== lastValue) {
    setLastValue(value)
    setText(display(value, decimals))
  }

  return (
    <div className={`relative w-full ${className}`}>
      <input
        type="text"
        inputMode="decimal"
        autoComplete="off"
        value={text}
        onChange={(event) => {
          const typed = event.target.value.replace(/[^\d\s.,-]/g, '')
          const parsed = parseDecimal(typed)
          setText(typed)
          setLastValue(parsed)
          onChange(parsed)
        }}
        onBlur={(event) => {
          const parsed = parseDecimal(text)
          if (parsed !== null) {
            // Keep the value equal to what is shown: 12,345 € becomes 12,35 € in both.
            const shown = decimals === undefined ? parsed : Number(parsed.toFixed(decimals))
            setText(display(shown, decimals))
            if (shown !== parsed) {
              setLastValue(shown)
              onChange(shown)
            }
          } else if (text.trim() === '') setText('')
          onBlur?.(event)
        }}
        className={`${controlClasses(invalid)} tabular text-right`}
        style={unit ? { paddingRight: `calc(${unit.length}ch + 28px)` } : undefined}
        {...a11y}
        {...rest}
      />
      {unit && (
        <span
          id={unitId}
          className={`pointer-events-none absolute top-1/2 right-3.5 -translate-y-1/2 font-bold ${rest.disabled ? 'text-disabled-ink' : 'text-muted'}`}
        >
          {unit}
        </span>
      )}
    </div>
  )
}
