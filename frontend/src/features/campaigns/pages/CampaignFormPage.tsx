import { useState, type FormEvent } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { CloudOff } from 'lucide-react'
import ActionDock from '../../../components/shell/ActionDock'
import FormScreen from '../../../components/shell/FormScreen'
import { Button } from '../../../components/ui/Button'
import { DateInput } from '../../../components/ui/DateInput'
import { Field } from '../../../components/ui/Field'
import { InlineAlert } from '../../../components/ui/InlineAlert'
import { TextInput } from '../../../components/ui/TextInput'
import { useToast } from '../../../components/ui/toastContext'
import { useList, useSaveRecord } from '../../../data/hooks'
import { usePermission, useSession } from '../../../data/session'
import { formatDate } from '../../../lib/format'
import { newId } from '../../../lib/ids'
import type { Campaign, CampaignCoverage, ID } from '../../../mocks/types'
import { CampaignLoadGate, NoCampaignPermission } from '../components/CampaignNotice'
import { CoveragePicker } from '../components/CoveragePicker'
import {
  areaInCoverage,
  campaignDependents,
  coverageDetail,
  dependentTotal,
  describeConflict,
  describeDependents,
  duplicateCoverage,
  executionConflicts,
  type Names,
} from '../lib/campaignRules'
import { coverageFromSelection, selectionFromCoverage, type CoverageSelection } from '../lib/coverageSelection'
import type { CampaignNoticeState } from '../lib/notice'
import { useCampaignData } from '../lib/useCampaignData'

interface Errors {
  name?: string
  plannedStart?: string
  plannedEnd?: string
  coverage?: string
  propertyErrors?: Record<ID, string>
}

const hasErrors = (e: Errors) =>
  Boolean(e.name || e.plannedStart || e.plannedEnd || e.coverage || Object.keys(e.propertyErrors ?? {}).length)

function focusFirstError() {
  requestAnimationFrame(() => {
    document.querySelector<HTMLElement>('form [aria-invalid="true"]')?.focus()
  })
}

function CampaignForm({ existing }: { existing: Campaign | null }) {
  const navigate = useNavigate()
  const { user, workspace, online } = useSession()
  const { showToast } = useToast()
  const { all, properties, parcels, names } = useCampaignData()
  const workPeriods = useList('workPeriods')
  const plans = useList('plans')
  const deliveries = useList('deliveries')
  const save = useSaveRecord('campaigns')

  const [name, setName] = useState(existing?.name ?? '')
  const [plannedStart, setPlannedStart] = useState(existing?.plannedStart ?? '')
  const [plannedEnd, setPlannedEnd] = useState(existing?.plannedEnd ?? '')
  const [selection, setSelection] = useState<CoverageSelection>(() => selectionFromCoverage(existing?.coverage ?? []))
  const [errors, setErrors] = useState<Errors>({})

  const coverageLocked = existing?.status === 'closed'
  const initialProperties = new Set(existing?.coverage.map((c) => c.propertyId) ?? [])
  const scope = user.propertyScope
  const choosable = properties.filter(
    (p) => initialProperties.has(p.id) || (!p.archived && (scope === 'all' || scope.includes(p.id))),
  )
  const closeTo = existing ? `/app/campaigns/${existing.id}` : '/app/campaigns'

  function validate(coverage: CampaignCoverage[]): Errors {
    const e: Errors = {}
    if (!name.trim()) e.name = 'Enter a name, for example "2026/27 Cortijo La Loma".'
    if (!plannedStart) e.plannedStart = 'Enter the planned start date.'
    if (plannedEnd && plannedStart && plannedEnd < plannedStart)
      e.plannedEnd = `The planned end can't be before the planned start (${formatDate(plannedStart)}).`

    if (coverageLocked) return e
    if (coverage.length === 0) {
      e.coverage = 'Choose at least one whole property or parcel.'
      return e
    }
    const duplicates = duplicateCoverage(coverage)
    if (duplicates.length > 0) {
      e.propertyErrors = Object.fromEntries(
        duplicates.map((id) => [id, 'Choose either the whole property or some of its parcels, not both.']),
      )
      e.coverage = `Fix the coverage of ${duplicates.map(names.property).join(', ')}: the whole property already includes its parcels.`
      return e
    }
    if (!existing) return e
    if (!workPeriods.data || !plans.data || !deliveries.data) {
      e.coverage = "Still checking this campaign's work and trips. Try again in a moment."
      return e
    }

    // A5: coverage that still has work, plans or trips can't be removed; no cascade deletion.
    const removed = campaignDependents(
      existing.id,
      { workPeriods: workPeriods.data, plans: plans.data, deliveries: deliveries.data },
      (area) => areaInCoverage(existing.coverage, area) && !areaInCoverage(coverage, area),
    )
    if (dependentTotal(removed) > 0) {
      e.coverage = `You can't remove this coverage yet: ${describeDependents(removed)} of this campaign are recorded there. Correct or delete them first through work and delivery corrections, then remove the area.`
      return e
    }
    // A4: an In progress campaign must keep exclusive execution in any area it adds.
    if (existing.status === 'in_progress') {
      const conflicts = executionConflicts(existing.id, coverage, all)
      if (conflicts.length > 0) e.coverage = `${conflicts.map((c) => describeConflict(c, names)).join(' ')} An area can be in progress in only one campaign.`
    }
    return e
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!online || save.isPending) return
    const coverage = coverageLocked && existing ? existing.coverage : coverageFromSelection(selection, choosable.map((p) => p.id))
    const found = validate(coverage)
    setErrors(found)
    if (hasErrors(found)) {
      focusFirstError()
      return
    }
    const fields = { name: name.trim(), plannedStart, plannedEnd: plannedEnd || null, coverage }
    if (existing) {
      await save.mutateAsync({ ...existing, ...fields })
      showToast('Campaign saved')
      navigate(`/app/campaigns/${existing.id}`, { replace: true })
    } else {
      const id = newId()
      const record: Campaign = {
        id,
        workspaceId: workspace.id,
        revision: 0,
        sync: 'local',
        updatedAt: new Date().toISOString(),
        status: 'planned',
        actualStart: null,
        actualEnd: null,
        archived: false,
        ...fields,
      }
      await save.mutateAsync(record)
      showToast('Campaign created')
      const state: CampaignNoticeState = { notice: 'created' }
      navigate(`/app/campaigns/${id}`, { replace: true, state })
    }
  }

  return (
    <FormScreen
      title={existing ? 'Edit campaign' : 'New campaign'}
      closeTo={closeTo}
      onSubmit={(e) => void onSubmit(e)}
      noValidate
      footer={
        <ActionDock split>
          <Button variant="secondary" size="lg" onClick={() => navigate(closeTo)}>
            Cancel
          </Button>
          <Button type="submit" size="lg" disabled={!online} loading={save.isPending}>
            {existing ? 'Save campaign' : 'Create campaign'}
          </Button>
        </ActionDock>
      }
    >
      {!online && (
        <InlineAlert tone="warn" icon={CloudOff} title="Needs a connection">
          {existing
            ? 'Changes to a campaign are checked by the server. Your edits stay on this screen; save when you are back online.'
            : 'Creating a campaign is checked by the server. Fill it in now and create it when you are back online.'}
        </InlineAlert>
      )}
      {save.isError && (
        <InlineAlert tone="err" role="alert" title="Couldn't save the campaign">
          Nothing was changed. Check the connection and try again; your entries are still here.
        </InlineAlert>
      )}
      {!existing && (
        <p className="text-small text-muted">
          A new campaign starts as Planned. It reserves no area until you start it, so it may overlap other campaigns.
        </p>
      )}
      <Field label="Name" required error={errors.name}>
        <TextInput value={name} onChange={(e) => setName(e.target.value)} autoComplete="off" maxLength={120} />
      </Field>
      <div className="grid grid-cols-1 gap-3.5 min-[400px]:grid-cols-2">
        <Field label="Planned start" required error={errors.plannedStart}>
          <DateInput value={plannedStart} onChange={setPlannedStart} />
        </Field>
        <Field label="Planned end" hint="Optional" error={errors.plannedEnd}>
          <DateInput value={plannedEnd} onChange={setPlannedEnd} min={plannedStart || undefined} />
        </Field>
      </div>
      {existing && existing.status !== 'planned' && (
        <p className="text-small text-muted">
          Actual dates are set when the campaign is started ({formatDate(existing.actualStart)}) and closed; they don't change here.
        </p>
      )}
      <CoveragePicker
        properties={choosable}
        parcels={parcels}
        selection={selection}
        onChange={(next) => {
          setSelection(next)
          if (errors.coverage || errors.propertyErrors) setErrors({ ...errors, coverage: undefined, propertyErrors: undefined })
        }}
        error={errors.coverage}
        propertyErrors={errors.propertyErrors}
        locked={coverageLocked}
        lockedReason={coverageLocked ? 'The campaign is closed. Reopen it to change its coverage.' : undefined}
      />
      {existing?.status === 'in_progress' && !coverageLocked && <CoverageNote existing={existing} names={names} />}
    </FormScreen>
  )
}

function CoverageNote({ existing, names }: { existing: Campaign; names: Names }) {
  return (
    <p className="text-small text-muted">
      This campaign is in progress in {existing.coverage.map((c) => `${names.property(c.propertyId)} (${coverageDetail(c, names).toLowerCase()})`).join(', ')}.
      Added areas must not be in progress in another campaign. Records already made are not moved to new areas.
    </p>
  )
}

export default function CampaignFormPage() {
  const { campaignId } = useParams()
  const canManage = usePermission('campaigns.manage')
  const { visible, isLoading, isError, refetch } = useCampaignData()
  const { workspace } = useSession()
  const existing = campaignId ? visible.find((c) => c.id === campaignId) ?? null : null
  const closeTo = campaignId ? `/app/campaigns/${campaignId}` : '/app/campaigns'

  if (!canManage) {
    return (
      <FormScreen title={campaignId ? 'Edit campaign' : 'New campaign'} closeTo={closeTo}>
        <NoCampaignPermission backTo={closeTo} action={campaignId ? 'edit campaigns' : 'create campaigns'} />
      </FormScreen>
    )
  }
  if (isLoading || isError || (campaignId && !existing)) {
    return (
      <FormScreen title={campaignId ? 'Edit campaign' : 'New campaign'} closeTo={closeTo}>
        <CampaignLoadGate isLoading={isLoading} isError={isError} found={!campaignId} onRetry={refetch}>
          {null}
        </CampaignLoadGate>
      </FormScreen>
    )
  }
  // Keyed so switching workspace or campaign starts the form afresh.
  return <CampaignForm key={`${workspace.id}-${existing?.id ?? 'new'}`} existing={existing} />
}
