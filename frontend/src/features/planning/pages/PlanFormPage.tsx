import type { ReactNode } from 'react'
import { useParams, useSearchParams } from 'react-router-dom'
import { CalendarDays, Lock } from 'lucide-react'
import type { ISODate, WorkPlan } from '../../../mocks/types'
import { useList } from '../../../data/hooks'
import { usePermission, useSession } from '../../../data/session'
import { formatDate } from '../../../lib/format'
import FormScreen from '../../../components/shell/FormScreen'
import { useCurrentCampaign } from '../../../components/shell/currentCampaignContext'
import { Button, ButtonLink } from '../../../components/ui/Button'
import { EmptyState } from '../../../components/ui/EmptyState'
import { ErrorState } from '../../../components/ui/ErrorState'
import { LoadingState } from '../../../components/ui/LoadingState'
import { PlanForm, type Source } from '../components/PlanForm'
import { addDays, businessToday, isIsoDate } from '../lib/dates'
import { draftFromAssignments, emptyDraft, type Draft } from '../lib/draft'
import { areaKey, coverageAreas, inScope } from '../lib/planning'
import { eligibleSource } from '../lib/sources'
import { useReferenceData } from '../lib/useReferenceData'
import { ApiDomainUnavailableError } from '../../../data/apiRepository'

const BACK = '/app/plans'

function Shell({ title, children }: { title: string; children: ReactNode }) {
  return (
    <FormScreen title={title} closeTo={BACK}>
      {children}
    </FormScreen>
  )
}

/** Plan work (UC-08): create one or several daily plans, copy a plan or edit one. */
export default function PlanFormPage() {
  const { planId } = useParams()
  const [params] = useSearchParams()
  const { user, workspace } = useSession()
  const canPlan = usePermission('plans.edit')
  const { campaign: current, campaigns, isLoading } = useCurrentCampaign()
  const plans = useList('plans')
  const periods = useList('workPeriods')
  const actualWorkAvailable = !periods.isError || !(periods.error instanceof ApiDomainUnavailableError)
  const refs = useReferenceData()
  const title = planId ? 'Edit plan' : 'Plan work'

  if (!canPlan) {
    return (
      <Shell title={title}>
        <EmptyState
          icon={Lock}
          title="You can't plan work"
          action={
            <ButtonLink to={BACK} variant="secondary">
              Back to schedule
            </ButtonLink>
          }
        >
          Planning needs the "Edit plans" permission. Ask the owner if you need it.
        </EmptyState>
      </Shell>
    )
  }
  if (isLoading || plans.isPending || (!periods.isError && periods.isPending) || refs.isPending) {
    return (
      <Shell title={title}>
        <LoadingState label="Loading plans and workers…" />
      </Shell>
    )
  }
  if (plans.isError || refs.isError || (periods.isError && actualWorkAvailable)) {
    return (
      <Shell title={title}>
        <ErrorState
          title="Couldn't load what planning needs"
          action={
            <Button
              variant="secondary"
              onClick={() => {
                void plans.refetch()
                if (actualWorkAvailable) void periods.refetch()
                refs.refetch()
              }}
            >
              Try again
            </Button>
          }
        >
          Nothing was changed. Check your connection and try again.
        </ErrorState>
      </Shell>
    )
  }

  const allPlans = plans.data ?? []
  const editing: WorkPlan | null = planId ? (allPlans.find((p) => p.id === planId) ?? null) : null
  if (planId && !editing) {
    return (
      <Shell title={title}>
        <ErrorState title="Plan not found" action={<ButtonLink to={BACK} variant="secondary">Back to schedule</ButtonLink>}>
          It may have been removed, or it is not available on this phone.
        </ErrorState>
      </Shell>
    )
  }
  const campaign = editing ? (campaigns.find((c) => c.id === editing.campaignId) ?? null) : current
  if (!campaign) {
    return (
      <Shell title={title}>
        <EmptyState icon={CalendarDays} title="No campaign to plan" action={<ButtonLink to="/app/campaigns" variant="secondary">Go to campaigns</ButtonLink>}>
          Plans belong to a harvest campaign. Create a campaign or pick one first.
        </EmptyState>
      </Shell>
    )
  }
  if (campaign.status === 'closed') {
    return (
      <Shell title={title}>
        <EmptyState icon={Lock} title="Campaign closed" action={<ButtonLink to={BACK} variant="secondary">Back to schedule</ButtonLink>}>
          Plans of a closed campaign are kept as a reference and can't be changed.
        </EmptyState>
      </Shell>
    )
  }

  const today = businessToday(workspace.timezone)
  const dateParam = params.get('date')
  const copyFrom = params.get('copyFrom')
  let draft: Draft
  let source: Source | null = null
  if (editing) {
    // Assignments outside the user's scope stay untouched on save (UC-09 A10).
    draft = draftFromAssignments(editing.assignments.filter((a) => inScope(user, a.area.propertyId)), [editing.date])
  } else {
    const copied = copyFrom ? allPlans.find((p) => p.id === copyFrom) : undefined
    if (copied) {
      const target: ISODate = isIsoDate(dateParam) ? dateParam : addDays(copied.date, 1)
      const { kept, note } = eligibleSource(copied.assignments, campaign, refs, user)
      draft = draftFromAssignments(kept, [target])
      source = { label: `Copied from the plan of ${formatDate(copied.date)}`, note }
    } else {
      draft = emptyDraft([isIsoDate(dateParam) ? dateParam : today])
      const areas = coverageAreas(campaign, refs, user)
      if (areas.length === 1) draft.areaKeys = [areaKey(areas[0])]
    }
  }

  return (
    <PlanForm
      key={`${planId ?? ''}|${copyFrom ?? ''}|${dateParam ?? ''}`}
      title={title}
      campaign={campaign}
      editing={editing}
      initialDraft={draft}
      initialSource={source}
      plans={allPlans}
      periods={actualWorkAvailable ? (periods.data ?? []).filter((p) => p.campaignId === campaign.id) : []}
      actualWorkAvailable={actualWorkAvailable}
      refs={refs}
      workers={refs.workerList}
      today={today}
    />
  )
}
