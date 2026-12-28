import { useRef, type ComponentProps } from 'react'
import { Search, X } from 'lucide-react'
import { IconButton } from './Button'
import { TextInput } from './TextInput'
import { useFieldContext } from './fieldControl'

type SearchInputProps = Omit<ComponentProps<'input'>, 'type' | 'value' | 'onChange'> & {
  value: string
  onChange: (value: string) => void
  /** Accessible name when not inside a <Field>, e.g. "Search workers". */
  label?: string
}

/** Filter-as-you-type field with a clear button that returns focus to the field. */
export function SearchInput({ value, onChange, label, disabled, className = '', ...rest }: SearchInputProps) {
  const field = useFieldContext()
  const inputRef = useRef<HTMLInputElement>(null)

  return (
    <div className={`relative w-full ${className}`}>
      <Search
        aria-hidden="true"
        className={`pointer-events-none absolute top-1/2 left-3.5 size-5 -translate-y-1/2 ${disabled ? 'text-disabled-ink' : 'text-muted'}`}
      />
      <TextInput
        ref={inputRef}
        type="search"
        enterKeyHint="search"
        autoComplete="off"
        aria-label={field ? undefined : label}
        value={value}
        disabled={disabled}
        onChange={(event) => onChange(event.target.value)}
        className="pr-13 pl-11 [&::-webkit-search-cancel-button]:appearance-none"
        {...rest}
      />
      {value !== '' && !disabled && (
        <IconButton
          icon={X}
          label="Clear search"
          onClick={() => {
            onChange('')
            inputRef.current?.focus()
          }}
          className="absolute top-1/2 right-0.5 -translate-y-1/2"
        />
      )}
    </div>
  )
}
