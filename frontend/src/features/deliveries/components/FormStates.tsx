import type { ReactNode } from 'react'
import ActionDock from '../../../components/shell/ActionDock'
import FormScreen from '../../../components/shell/FormScreen'
import { Button, ButtonLink } from '../../../components/ui/Button'
import { ErrorState } from '../../../components/ui/ErrorState'
import { LoadingState } from '../../../components/ui/LoadingState'

/** A form screen while its record loads, so the shell's navigation never flashes in between. */
export function FormLoading({ title, closeTo }: { title: string; closeTo: string }) {
  return (
    <FormScreen title={title} closeTo={closeTo}>
      <LoadingState label="Loading…" rows={2} />
    </FormScreen>
  )
}

export function FormLoadError({ title, closeTo, onRetry }: { title: string; closeTo: string; onRetry: () => void }) {
  return (
    <FormScreen title={title} closeTo={closeTo}>
      <ErrorState title="Couldn't load this trip" action={<Button onClick={onRetry}>Try again</Button>}>
        Check the connection and try again. Entries saved on this phone are safe.
      </ErrorState>
    </FormScreen>
  )
}

/** The form cannot be used (trip missing, cancelled, no permission…): explain why and offer a way back. */
export function FormBlocked({ title, closeTo, backLabel = 'Back to trip', children }: { title: string; closeTo: string; backLabel?: string; children: ReactNode }) {
  return (
    <FormScreen
      title={title}
      closeTo={closeTo}
      footer={
        <ActionDock>
          <ButtonLink to={closeTo} variant="secondary" size="lg" block>
            {backLabel}
          </ButtonLink>
        </ActionDock>
      }
    >
      {children}
    </FormScreen>
  )
}

/** Heading of a group of fields, as in the "Register trip" mockup. */
export function FieldsetTitle({ children }: { children: ReactNode }) {
  return <h2 className="mt-1 font-display text-[19px] leading-tight font-bold">{children}</h2>
}

/** Cancel + Save, or only "Back to trip" when the user may look but not change. */
export function FormFooter({ closeTo, readOnly, saving, saveLabel }: { closeTo: string; readOnly: boolean; saving: boolean; saveLabel: string }) {
  if (readOnly)
    return (
      <ActionDock>
        <ButtonLink to={closeTo} variant="secondary" size="lg" block>
          Back to trip
        </ButtonLink>
      </ActionDock>
    )
  return (
    <ActionDock split>
      <ButtonLink to={closeTo} variant="tertiary" size="lg">
        Cancel
      </ButtonLink>
      <Button type="submit" size="lg" loading={saving}>
        {saveLabel}
      </Button>
    </ActionDock>
  )
}
