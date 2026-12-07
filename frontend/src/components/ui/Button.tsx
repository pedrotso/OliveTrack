import type { ButtonHTMLAttributes, ReactNode } from 'react'
import { Link, type LinkProps } from 'react-router-dom'
import type { LucideIcon } from 'lucide-react'
import { buttonClasses, type ButtonSize, type ButtonVariant } from './buttonStyles'

interface StyleProps {
  variant?: ButtonVariant
  size?: ButtonSize
  block?: boolean
  icon?: LucideIcon
}

function Content({ icon: Icon, loading, children }: { icon?: LucideIcon; loading?: boolean; children: ReactNode }) {
  return (
    <>
      {loading ? (
        <span aria-hidden="true" className="size-[18px] animate-spin rounded-full border-[3px] border-current border-t-transparent motion-reduce:animate-none" />
      ) : (
        Icon && <Icon aria-hidden="true" className="size-5 shrink-0" />
      )}
      {children}
    </>
  )
}

type ButtonProps = StyleProps & ButtonHTMLAttributes<HTMLButtonElement> & { loading?: boolean }

/** One primary button per screen. Secondary for alternatives, tertiary for low-risk actions. */
export function Button({ variant, size, block, icon, loading = false, className = '', type = 'button', children, ...rest }: ButtonProps) {
  return (
    <button
      type={type}
      aria-busy={loading || undefined}
      disabled={rest.disabled || loading}
      className={`${buttonClasses({ variant, size, block })} ${className}`}
      {...rest}
    >
      <Content icon={icon} loading={loading}>
        {children}
      </Content>
    </button>
  )
}

/** Navigation styled as a button, for actions that open another screen. */
export function ButtonLink({ variant, size, block, icon, className = '', children, ...rest }: StyleProps & LinkProps) {
  return (
    <Link className={`${buttonClasses({ variant, size, block })} ${className}`} {...rest}>
      <Content icon={icon}>{children}</Content>
    </Link>
  )
}

type IconButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  icon: LucideIcon
  /** Accessible name; icon-only buttons always need one. */
  label: string
  bordered?: boolean
}

/** 48 × 48 icon-only button. */
export function IconButton({ icon: Icon, label, bordered = false, className = '', type = 'button', ...rest }: IconButtonProps) {
  return (
    <button
      type={type}
      aria-label={label}
      title={label}
      className={`inline-flex size-12 shrink-0 items-center justify-center rounded-control text-ink hover:bg-olival-100 disabled:text-disabled-ink ${
        bordered ? 'border-2 border-line bg-surface' : ''
      } ${className}`}
      {...rest}
    >
      <Icon aria-hidden="true" className="size-6" />
    </button>
  )
}
