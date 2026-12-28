import type { ReactNode } from 'react'
import { Archive, CloudOff, Lock, SearchX } from 'lucide-react'
import { InlineAlert } from '../../../components/ui/InlineAlert'
import { EmptyState } from '../../../components/ui/EmptyState'
import { ButtonLink } from '../../../components/ui/Button'

/** Section heading inside a detail screen (the PageHeader holds the h1), with an optional small action. */
export function SectionHeading({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className="mt-2 flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
      <h2 className="font-display text-section font-bold">{children}</h2>
      {action}
    </div>
  )
}

/** Shown while offline to users who could otherwise change the structure (UC-05 A6, BR-013). */
export function NeedsConnection({ children }: { children: ReactNode }) {
  return (
    <InlineAlert tone="info" icon={CloudOff} title="Needs a connection">
      {children}
    </InlineAlert>
  )
}

/** Text-and-icon marker for archived records; never colour alone. */
export function ArchivedLabel() {
  return (
    <span className="inline-flex items-center gap-1 rounded-lg border-2 border-muted px-2 py-0.5 text-[14px] leading-5 font-bold text-muted">
      <Archive aria-hidden="true" className="size-4 shrink-0" />
      Archived
    </span>
  )
}

/** The record is not on this phone or not in the user's scope. Missing local data is not proof it does not exist. */
export function NotAvailable({ what, backTo, backLabel }: { what: string; backTo: string; backLabel: string }) {
  return (
    <EmptyState
      icon={SearchX}
      title={`${what} not available`}
      action={
        <ButtonLink to={backTo} variant="secondary">
          {backLabel}
        </ButtonLink>
      }
    >
      It may be outside the properties you can see, or not yet downloaded to this phone.
    </EmptyState>
  )
}

/** For create/edit screens opened without the properties.manage permission. */
export function NoPermission({ backTo, backLabel }: { backTo: string; backLabel: string }) {
  return (
    <EmptyState
      icon={Lock}
      title="You can't change properties"
      action={
        <ButtonLink to={backTo} variant="secondary">
          {backLabel}
        </ButtonLink>
      }
    >
      Ask the owner for permission to manage properties.
    </EmptyState>
  )
}
