import type { LucideIcon } from 'lucide-react'
import { useFieldControl, useFieldContext } from './fieldControl'

export interface SegmentedOption<T extends string> {
  value: T
  label: string
  icon?: LucideIcon
  /** 'ink' fills the selected segment with ink instead of olive, e.g. for "Absent". */
  tone?: 'olival' | 'ink'
}

interface SegmentedProps<T extends string> {
  /** 2 to 4 options. */
  options: SegmentedOption<T>[]
  /** null when nothing is chosen yet. */
  value: T | null
  onChange: (value: T) => void
  /** Accessible name when not inside a <Field group>, e.g. "Maria Fernandes attendance". */
  label?: string
  disabled?: boolean
  className?: string
}

// Options sit side by side only when each gets about 4.5rem; otherwise (narrow phones, 200 % zoom) they
// stack, so words never break mid-word. Focus uses an inset ring because the rounded group clips overflow.
const sideBySide: Record<number, string> = {
  2: '@[9rem]:grid-flow-col @[9rem]:[&>*+*]:border-t-0 @[9rem]:[&>*+*]:border-l-2',
  3: '@[13.5rem]:grid-flow-col @[13.5rem]:[&>*+*]:border-t-0 @[13.5rem]:[&>*+*]:border-l-2',
  4: '@[18rem]:grid-flow-col @[18rem]:[&>*+*]:border-t-0 @[18rem]:[&>*+*]:border-l-2',
}

/** Full-width choice between 2–4 options. The chosen one is filled and announced as pressed. */
export function Segmented<T extends string>({ options, value, onChange, label, disabled = false, className = '' }: SegmentedProps<T>) {
  const field = useFieldContext()
  const { invalid, a11y } = useFieldControl({})
  const border = disabled ? 'border-line' : invalid ? 'border-err' : 'border-olival-600'

  return (
    <div className={`@container w-full ${className}`}>
      <div
        role="group"
        aria-label={field ? undefined : label}
        aria-labelledby={field ? field.labelId : undefined}
        aria-describedby={a11y['aria-describedby']}
        className={`grid w-full auto-cols-fr grid-flow-row overflow-hidden rounded-control border-2 [&>*+*]:border-t-2 ${sideBySide[options.length] ?? sideBySide[4]} ${border}`}
      >
        {options.map(({ value: optionValue, label: optionLabel, icon: Icon, tone = 'olival' }) => {
          const selected = optionValue === value
          const state = disabled
            ? selected
              ? 'bg-disabled-ink text-white'
              : 'bg-disabled text-disabled-ink'
            : selected
              ? tone === 'ink'
                ? 'bg-ink text-white'
                : 'bg-olival-600 text-white'
              : 'bg-surface text-olival-700 hover:bg-olival-100'
          return (
            <button
              key={optionValue}
              type="button"
              aria-pressed={selected}
              disabled={disabled}
              onClick={() => onChange(optionValue)}
              className={`inline-flex min-h-12 min-w-0 items-center justify-center gap-1.5 px-2 py-1.5 text-center text-small font-bold select-none focus-visible:shadow-[inset_0_0_0_2px_var(--color-ink),inset_0_0_0_5px_var(--color-azeite-500)] disabled:cursor-not-allowed ${border} ${state}`}
            >
              {Icon && <Icon aria-hidden="true" className="size-[18px] shrink-0" />}
              <span className="min-w-0 break-words">{optionLabel}</span>
            </button>
          )
        })}
      </div>
    </div>
  )
}
