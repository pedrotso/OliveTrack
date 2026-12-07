import type { ReactNode } from 'react'
import { Lock } from 'lucide-react'
import { Button, ButtonLink } from '../../../components/ui/Button'
import { EmptyState } from '../../../components/ui/EmptyState'
import { ErrorState } from '../../../components/ui/ErrorState'
import { LoadingState } from '../../../components/ui/LoadingState'

/** Loading, failed or missing campaign: the same three answers on every campaign screen. */
export function CampaignLoadGate({
  isLoading,
  isError,
  found,
  onRetry,
  children,
}: {
  isLoading: boolean
  isError: boolean
  found: boolean
  onRetry: () => void
  children: ReactNode
}) {
  if (isLoading) return <LoadingState label="Loading campaign…" rows={2} />
  if (isError) {
    return (
      <ErrorState
        title="Couldn't load the campaign"
        action={
          <Button variant="secondary" onClick={onRetry}>
            Try again
          </Button>
        }
      >
        Check the connection and try again. Nothing was changed.
      </ErrorState>
    )
  }
  if (!found) {
    return (
      <EmptyState
        title="Campaign not found"
        action={
          <ButtonLink to="/app/campaigns" variant="secondary">
            See all campaigns
          </ButtonLink>
        }
      >
        It may have been deleted, or it covers no property you can see.
      </EmptyState>
    )
  }
  return <>{children}</>
}

/** Shown instead of a management screen to users without the `campaigns.manage` permission. */
export function NoCampaignPermission({ backTo, action }: { backTo: string; action: string }) {
  return (
    <EmptyState
      icon={Lock}
      title={`You can't ${action}`}
      action={
        <ButtonLink to={backTo} variant="secondary">
          Back to campaign
        </ButtonLink>
      }
    >
      Only the owner, or a manager the owner allowed to manage campaigns, can do this.
    </EmptyState>
  )
}
