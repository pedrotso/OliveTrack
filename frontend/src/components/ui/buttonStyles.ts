// Shared button classes, also for links and custom controls that must look like buttons.
export type ButtonVariant = 'primary' | 'secondary' | 'tertiary' | 'danger' | 'danger-solid'
export type ButtonSize = 'sm' | 'md' | 'lg'

const base =
  'inline-flex items-center justify-center gap-2 rounded-control border-2 font-body font-bold select-none ' +
  'disabled:cursor-not-allowed disabled:border-transparent disabled:bg-disabled disabled:text-disabled-ink disabled:no-underline'

const variants: Record<ButtonVariant, string> = {
  primary: 'border-transparent bg-olival-600 text-white hover:bg-olival-700 active:bg-olival-700',
  secondary: 'border-olival-600 bg-olival-100 text-olival-700 hover:bg-olival-200 active:bg-olival-200',
  tertiary:
    'border-transparent bg-transparent text-olival-600 underline decoration-2 underline-offset-4 hover:bg-olival-100',
  danger: 'border-err bg-surface text-err hover:bg-err-bg',
  'danger-solid': 'border-transparent bg-err text-white hover:brightness-95',
}

// lg for the fixed screen action, md by default, sm only inline next to other content (still ≥ 40 px, spaced).
const sizes: Record<ButtonSize, string> = {
  sm: 'min-h-10 px-3.5 text-small',
  md: 'min-h-12 px-5 text-body',
  lg: 'min-h-14 px-6 text-[18px]',
}

export function buttonClasses({ variant = 'primary', size = 'md', block = false }: { variant?: ButtonVariant; size?: ButtonSize; block?: boolean } = {}): string {
  const tertiaryPadding = variant === 'tertiary' ? ' px-2.5' : ''
  return `${base} ${variants[variant]} ${sizes[size]}${tertiaryPadding}${block ? ' w-full' : ''}`
}
