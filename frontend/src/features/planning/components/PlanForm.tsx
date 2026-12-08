import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import { CalendarPlus, Copy, History, Info, Plus, Smartphone, Trash2, X } from 'lucide-react'
import type { Campaign, ID, ISODate, WorkPeriod, WorkPlan, Worker } from '../../../mocks/types'
import { useSaveRecord } from '../../../data/hooks'
import { useSession } from '../../../data/session'
import { formatDate } from '../../../lib/format'
import { newId } from '../../../lib/ids'
import ActionDock from '../../../components/shell/ActionDock'
import FormScreen from '../../../components/shell/FormScreen'
import { BottomSheet } from '../../../components/ui/BottomSheet'
import { Button, IconButton } from '../../../components/ui/Button'
import { Card } from '../../../components/ui/Card'
import { Checkbox } from '../../../components/ui/Checkbox'
import { ConfirmSheet } from '../../../components/ui/ConfirmSheet'
import { DateInput } from '../../../components/ui/DateInput'
import { Field } from '../../../components/ui/Field'
import { InlineAlert } from '../../../components/ui/InlineAlert'
import { SearchInput } from '../../../components/ui/SearchInput'
import { TextArea } from '../../../components/ui/TextArea'
import { useToast } from '../../../components/ui/toastContext'
import { weekdayName } from '../lib/dates'
import {
  assignmentsFromDraft,
  assignmentsFromWork,
  combine,
  draftFromAssignments,
  emptyPart,
  groupArea,
  partsOf,
  validateDraft,
  type Draft,
  type ExistingChoice,
  type Part,
} from '../lib/draft'
import { areaKey, areaLabel, countWorkers, coverageAreas, inScope, parseAreaKey, plural, taskLabels, type ReferenceMaps } from '../lib/planning'
import { eligibleSource } from '../lib/sources'
import { PartEditor } from './PartEditor'
import { ActualWorkSheet, CopyPlanSheet } from './SourceSheets'

export interface Source {
  label: string
  /** What was left out (inactive workers, areas outside the campaign). */
  note: string | null
}

interface PlanFormProps {
  title: string
  campaign: Campaign
  editing: WorkPlan | null
  initialDraft: Draft
  initialSource: Source | null
  /** All plans of the workspace, for existing plans on target dates and overlap checks. */
  plans: WorkPlan[]
  /** Actual work of this campaign (A6, A12). */
  periods: WorkPeriod[]
  refs: ReferenceMaps
  workers: Worker[]
  today: ISODate
}

function Step({ n, title, hint, error, children }: { n: number; title: string; hint?: ReactNode; error?: string; children: ReactNode }) {
  return (
    <fieldset className="flex min-w-0 flex-col gap-3">
      <legend className="mb-3 font-display text-[19px] font-bold">
        {n}. {title}
      </legend>
      {hint && <p className="-mt-2 text-small text-muted">{hint}</p>}
      {error && (
        <InlineAlert tone="err" role="alert">
          <span data-error tabIndex={-1}>
            {error}
          </span>
        </InlineAlert>
      )}
      {children}
    </fieldset>
  )
}

const sortDates = (dates: ISODate[]) => [...new Set(dates)].sort()

function partSummary(part: Part, refs: ReferenceMaps, multiArea: boolean) {
  const bits = [
    multiArea && part.areaKey ? areaLabel(parseAreaKey(part.areaKey), refs) : '',
    part.task ? taskLabels[part.task] : 'Task not decided',
    part.start && part.end ? `${part.start}–${part.end}${part.nextDay ? ' (next day)' : ''}` : 'No hours yet',
  ]
  return bits.filter(Boolean).join(' · ')
}

/** The plan form (UC-08): steps in one scroll, then one independent daily plan per date (step 10). */
export function PlanForm({ title, campaign, editing, initialDraft, initialSource, plans, periods, refs, workers, today }: PlanFormProps) {
  const navigate = useNavigate()
  const { user, workspace, online } = useSession()
  const { showToast } = useToast()
  const savePlan = useSaveRecord('plans')

  const [draft, setDraft] = useState(initialDraft)
  const [initialJson] = useState(() => JSON.stringify(initialDraft))
  const [source, setSource] = useState(initialSource)
  const [submitted, setSubmitted] = useState(false)
  const [focusTick, setFocusTick] = useState(0)
  const [sheet, setSheet] = useState<'copy' | 'actual' | 'existing' | 'discard' | null>(null)
  const [saving, setSaving] = useState(false)
  const [saveFailed, setSaveFailed] = useState(false)
  const [newDate, setNewDate] = useState('')
  const [search, setSearch] = useState('')
  /** Workers whose individual values are open for editing. */
  const [expanded, setExpanded] = useState<Set<ID>>(() => new Set())
  const formRef = useRef<HTMLDivElement>(null)

  const set = (changes: Partial<Draft>) => setDraft((d) => ({ ...d, ...changes }))
  const backTo = `/app/plans?date=${draft.dates[0] ?? editing?.date ?? today}`

  // ---- Reference lists ----
  const areas = useMemo(() => coverageAreas(campaign, refs, user), [campaign, refs, user])
  const areaOptions = draft.areaKeys.map((key) => ({ value: key, label: areaLabel(parseAreaKey(key), refs) }))
  const activeWorkers = useMemo(() => workers.filter((w) => w.active).sort((a, b) => a.fullName.localeCompare(b.fullName)), [workers])
  const inactiveWorkers = workers.filter((w) => !w.active)
  const visibleWorkers = activeWorkers.filter((w) => w.fullName.toLowerCase().includes(search.trim().toLowerCase()))
  const selected = new Set(draft.workerIds)
  const selectedInactive = draft.workerIds.filter((id) => refs.workers.get(id)?.active === false)
  const campaignPlans = plans.filter((p) => p.campaignId === campaign.id)

  /** Plans of this campaign already on the target dates (A7); the plan being edited is not one of them. */
  const existingOn = (date: ISODate) => campaignPlans.filter((p) => p.date === date && p.id !== editing?.id)
  const existingDates = editing ? [] : draft.dates.filter((d) => existingOn(d).length > 0)

  const errors = useMemo(
    () => validateDraft(draft, { workers: refs.workers, plans, campaignId: campaign.id, editingId: editing?.id ?? null }),
    [draft, refs.workers, plans, campaign.id, editing],
  )
  const shown = submitted ? errors : {}
  const errorCount = Object.keys(errors).length

  // After a failed save, bring the first problem into view.
  useEffect(() => {
    if (focusTick === 0) return
    const first = formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"], [data-error]')
    first?.scrollIntoView({ block: 'center' })
    first?.focus({ preventScroll: true })
  }, [focusTick])

  // ---- Sources (A5, A6) ----
  const applySource = (assignments: Parameters<typeof eligibleSource>[0], label: string) => {
    const { kept, note } = eligibleSource(assignments, campaign, refs, user)
    setDraft((d) => ({ ...draftFromAssignments(kept, d.dates, d.notes), notes: d.notes }))
    setSource({ label, note })
    setSheet(null)
  }

  // ---- Save ----
  const visible = (a: { area: { propertyId: ID } }) => inScope(user, a.area.propertyId)

  async function save(choice: ExistingChoice) {
    setSheet(null)
    setSaving(true)
    setSaveFailed(false)
    const proposal = assignmentsFromDraft(draft)
    const notes = draft.notes.trim() || null
    const records: WorkPlan[] = editing
      ? [{ ...editing, assignments: combine(editing.assignments, proposal, 'replace', visible), notes }]
      : draft.dates.map((date) => {
          const existing = existingOn(date)[0]
          if (existing) return { ...existing, assignments: combine(existing.assignments, proposal, choice, visible), notes: notes ?? existing.notes }
          return {
            id: newId(),
            workspaceId: workspace.id,
            revision: 0,
            sync: 'local',
            updatedAt: new Date().toISOString(),
            campaignId: campaign.id,
            date,
            assignments: proposal,
            notes,
          }
        })
    try {
      for (const record of records) await savePlan.mutateAsync(record)
    } catch {
      setSaving(false)
      setSaveFailed(true)
      return
    }
    const one = records.length === 1
    const what = one ? 'Plan saved' : `${records.length} plans saved`
    if (online) showToast(what)
    else showToast(`${what} on this phone. ${one ? 'It' : 'They'} will be sent when you're back online.`, { icon: Smartphone })
    navigate(`/app/plans?date=${records.map((r) => r.date).sort()[0]}`)
  }

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setSubmitted(true)
    if (errorCount > 0) {
      setFocusTick((t) => t + 1)
      return
    }
    if (existingDates.length > 0) setSheet('existing')
    else void save('merge')
  }

  const close = () => (JSON.stringify(draft) !== initialJson ? setSheet('discard') : navigate(backTo))

  // ---- Individual changes (A2, A3) ----
  const setParts = (workerId: ID, parts: Part[] | null) =>
    setDraft((d) => {
      const custom = { ...d.custom }
      if (parts) custom[workerId] = parts
      else delete custom[workerId]
      return { ...d, custom }
    })

  const toggleWorker = (id: ID, on: boolean) =>
    setDraft((d) => {
      const custom = { ...d.custom }
      if (!on) delete custom[id]
      return { ...d, workerIds: on ? [...d.workerIds, id] : d.workerIds.filter((w) => w !== id), custom }
    })

  const allVisibleSelected = visibleWorkers.length > 0 && visibleWorkers.every((w) => selected.has(w.id))
  const proposal = assignmentsFromDraft(draft)

  return (
    <FormScreen
      title={title}
      closeTo={backTo}
      closeLabel="Cancel"
      onClose={close}
      onSubmit={onSubmit}
      noValidate
      footer={
        <ActionDock split>
          <Button size="lg" variant="tertiary" onClick={close} disabled={saving}>
            Cancel
          </Button>
          <Button size="lg" type="submit" loading={saving}>
            Save plan
          </Button>
        </ActionDock>
      }
    >
      <div ref={formRef} className="flex flex-col gap-6">
        <InlineAlert tone="info" icon={Info}>
          A plan says who is expected to work where. It doesn't confirm attendance or hours worked. Only{' '}
          <b>{campaign.name}</b> is planned here.
        </InlineAlert>

        {submitted && errorCount > 0 && (
          <InlineAlert tone="err" role="alert" title={`Fix ${plural(errorCount, 'problem')} before saving`}>
            Your entries are kept. Each problem is shown next to its field.
          </InlineAlert>
        )}
        {saveFailed && (
          <InlineAlert tone="err" role="alert" title="Couldn't save the plan">
            Your entries are kept. Try again.
          </InlineAlert>
        )}

        {!editing && (
          <Card className="flex flex-col gap-2.5">
            <p className="font-bold">Start from</p>
            {source ? (
              <div className="flex items-center justify-between gap-2 rounded-control border-2 border-olival-600 py-1 pr-1 pl-3">
                <span className="min-w-0 text-small">
                  <b>{source.label}</b>
                  <span className="block text-caption text-muted">
                    {plural(countWorkers(proposal), 'worker')} proposed for review. The source stays unchanged.
                  </span>
                </span>
                <IconButton
                  icon={X}
                  label="Clear the copied plan"
                  onClick={() => {
                    setSource(null)
                    setDraft((d) => ({ ...d, areaKeys: [], workerIds: [], defaults: emptyPart(), custom: {} }))
                  }}
                />
              </div>
            ) : (
              <p className="text-small text-muted">A new plan, or reuse one to save typing.</p>
            )}
            {source?.note && <InlineAlert tone="warn">{source.note}</InlineAlert>}
            <div className="flex flex-wrap gap-2">
              <Button variant="secondary" icon={Copy} onClick={() => setSheet('copy')}>
                Copy a plan
              </Button>
              <Button variant="secondary" icon={History} onClick={() => setSheet('actual')}>
                Use actual work
              </Button>
            </div>
          </Card>
        )}

        {/* 1. Dates (A4) */}
        <Step
          n={1}
          title={editing ? 'Date' : 'Dates'}
          hint={editing ? undefined : 'Each date gets its own plan, which you can change later without touching the others.'}
          error={shown.dates}
        >
          {editing ? (
            <p>
              {weekdayName(editing.date)} <span className="font-display tabular">{formatDate(editing.date)}</span>
            </p>
          ) : (
            <>
              {draft.dates.length > 0 && (
                <ul className="flex flex-col gap-1.5">
                  {draft.dates.map((date) => {
                    const existing = existingOn(date)
                    return (
                      <li key={date} className="flex items-center gap-2 rounded-control border border-line bg-surface py-1 pr-1 pl-3">
                        <span className="min-w-0 flex-1">
                          {weekdayName(date)} <span className="font-display tabular">{formatDate(date)}</span>
                          {existing.length > 0 && (
                            <span className="block text-caption font-bold text-warn">
                              Already has a plan ({plural(countWorkers(existing.flatMap((p) => p.assignments)), 'worker')}). You'll choose to merge or replace.
                            </span>
                          )}
                        </span>
                        <IconButton icon={Trash2} label={`Remove ${formatDate(date)}`} onClick={() => set({ dates: draft.dates.filter((d) => d !== date) })} />
                      </li>
                    )
                  })}
                </ul>
              )}
              <div className="flex flex-wrap items-end gap-2">
                <Field label="Add a date" className="min-w-40 flex-1">
                  <DateInput value={newDate} onChange={setNewDate} />
                </Field>
                <Button
                  variant="secondary"
                  icon={CalendarPlus}
                  disabled={!newDate || draft.dates.includes(newDate)}
                  onClick={() => {
                    set({ dates: sortDates([...draft.dates, newDate]) })
                    setNewDate('')
                  }}
                >
                  Add date
                </Button>
              </div>
            </>
          )}
          {editing && periods.some((p) => p.date === editing.date) && (
            <InlineAlert tone="info">
              Actual work is already recorded for this day. The plan stays the reference for what was expected; changing it does not change
              recorded work.
            </InlineAlert>
          )}
        </Step>

        {/* 2. Work areas (A3) */}
        <Step n={2} title="Work areas" hint="Only areas in this campaign that you can plan." error={shown.areas}>
          {areas.length === 0 ? (
            <InlineAlert tone="warn">This campaign has no work areas you can plan. Ask the owner to check its coverage.</InlineAlert>
          ) : (
            [...new Set(areas.map((a) => a.propertyId))].map((propertyId) => (
              <div key={propertyId} className="flex flex-col">
                <p className="text-small font-bold text-muted">{refs.properties.get(propertyId)?.name ?? 'Unknown property'}</p>
                {areas
                  .filter((a) => a.propertyId === propertyId)
                  .map((area) => {
                    const key = areaKey(area)
                    return (
                      <Checkbox
                        key={key}
                        checked={draft.areaKeys.includes(key)}
                        onChange={(on) => set({ areaKeys: on ? [...draft.areaKeys, key] : draft.areaKeys.filter((k) => k !== key) })}
                        label={area.parcelId ? (refs.parcels.get(area.parcelId)?.name ?? 'Unknown parcel') : 'Whole property'}
                      />
                    )
                  })}
              </div>
            ))
          )}
          {draft.areaKeys.length > 1 && <p className="text-small text-muted">Choose the group's area in step 4 and move single workers in step 5.</p>}
        </Step>

        {/* 3. Workers (A8) */}
        <Step n={3} title="Workers" error={shown.workers}>
          {selectedInactive.length > 0 && (
            <InlineAlert tone="err" title="Inactive workers in this plan">
              <ul className="mt-1 flex flex-col gap-1">
                {selectedInactive.map((id) => (
                  <li key={id} className="flex flex-wrap items-center justify-between gap-x-2">
                    <span data-error={shown[`worker.${id}`] ? true : undefined} tabIndex={-1}>
                      {refs.workers.get(id)?.fullName}
                    </span>
                    <Button variant="tertiary" size="sm" onClick={() => toggleWorker(id, false)}>
                      Remove from plan
                    </Button>
                  </li>
                ))}
              </ul>
              <p className="mt-1">Remove them, or ask someone who manages workers to reactivate them.</p>
            </InlineAlert>
          )}
          <SearchInput label="Search workers" placeholder="Search by name" value={search} onChange={setSearch} />
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-small font-bold" aria-live="polite">
              {selected.size} of {activeWorkers.length} selected
            </p>
            <Button
              variant="tertiary"
              size="sm"
              disabled={visibleWorkers.length === 0}
              onClick={() => {
                const ids = visibleWorkers.map((w) => w.id)
                if (allVisibleSelected) setDraft((d) => ({ ...d, workerIds: d.workerIds.filter((id) => !ids.includes(id)) }))
                else setDraft((d) => ({ ...d, workerIds: [...d.workerIds, ...ids.filter((id) => !d.workerIds.includes(id))] }))
              }}
            >
              {allVisibleSelected ? 'Clear all' : 'Select all'}
            </Button>
          </div>
          <Card flush>
            {visibleWorkers.length === 0 ? (
              <p className="px-3 py-3 text-small text-muted">No active worker matches "{search}".</p>
            ) : (
              <ul className="divide-y divide-line">
                {visibleWorkers.map((w) => (
                  <li key={w.id} className="px-3">
                    <Checkbox
                      checked={selected.has(w.id)}
                      onChange={(on) => toggleWorker(w.id, on)}
                      label={
                        <>
                          {w.fullName}
                          {(w.canOperateMachinery || w.isDriver) && (
                            <span className="block text-caption font-normal text-muted">
                              {[w.canOperateMachinery && 'Can operate machinery', w.isDriver && 'Driver'].filter(Boolean).join(' · ')}
                            </span>
                          )}
                        </>
                      }
                    />
                  </li>
                ))}
              </ul>
            )}
          </Card>
          {inactiveWorkers.length > 0 && (
            <p className="text-small text-muted">
              {plural(inactiveWorkers.length, 'inactive worker')} not listed ({inactiveWorkers.map((w) => w.fullName).join(', ')}). Only active
              workers can be planned.
            </p>
          )}
        </Step>

        {/* 4. Group values (A1) */}
        <Step n={4} title="Hours and task for the group" hint="All optional: a plan can just say who works where. Add the rest later.">
          <PartEditor
            part={{ ...draft.defaults, areaKey: groupArea(draft) }}
            onChange={(defaults) => set({ defaults })}
            areaOptions={areaOptions}
            prefix="group"
            errors={shown}
          />
        </Step>

        {/* 5. Individual changes (A2, A3) */}
        <Step n={5} title="Individual changes" hint="Change one worker without changing the others, e.g. another task, other hours or a second area.">
          {draft.workerIds.length === 0 ? (
            <p className="text-small text-muted">Select workers in step 3 first.</p>
          ) : (
            <Card flush>
              <ul className="divide-y divide-line">
                {draft.workerIds
                  .filter((id) => refs.workers.get(id)?.active !== false)
                  .map((id) => {
                    const name = refs.workers.get(id)?.fullName ?? 'Unknown worker'
                    const custom = draft.custom[id]
                    const parts = partsOf(draft, id)
                    const error = shown[`worker.${id}`]
                    const partError = Object.keys(shown).some((k) => k.startsWith(`w.${id}.`))
                    const open = Boolean(custom) && (expanded.has(id) || partError)
                    return (
                      <li key={id} className="flex flex-col gap-2 px-3 py-2.5">
                        <div className="flex flex-wrap items-center justify-between gap-x-2">
                          <span className="min-w-0">
                            <b>{name}</b>
                            <span className="block text-caption text-muted">
                              {custom ? 'Individual: ' : 'Group values · '}
                              {parts.map((p) => partSummary(p, refs, draft.areaKeys.length > 1)).join('; ')}
                            </span>
                          </span>
                          <span className="flex flex-wrap gap-1">
                            {custom && (
                              <Button variant="tertiary" size="sm" onClick={() => setParts(id, null)}>
                                Use group values
                              </Button>
                            )}
                            {!open && (
                              <Button
                                variant="tertiary"
                                size="sm"
                                onClick={() => {
                                  if (!custom) setParts(id, parts)
                                  setExpanded((s) => new Set(s).add(id))
                                }}
                              >
                                Change<span className="sr-only"> {name}</span>
                              </Button>
                            )}
                            {open && !partError && (
                              <Button
                                variant="tertiary"
                                size="sm"
                                onClick={() =>
                                  setExpanded((s) => {
                                    const next = new Set(s)
                                    next.delete(id)
                                    return next
                                  })
                                }
                              >
                                Done<span className="sr-only"> with {name}</span>
                              </Button>
                            )}
                          </span>
                        </div>
                        {error && (
                          <InlineAlert tone="err">
                            <span data-error tabIndex={-1}>
                              {error}
                            </span>
                          </InlineAlert>
                        )}
                        {open && custom?.map((part, i) => (
                          <div key={i} className="flex flex-col gap-2 rounded-control border border-line p-3">
                            {custom.length > 1 && <p className="text-small font-bold">Area {i + 1}</p>}
                            <PartEditor
                              part={part}
                              onChange={(next) => setParts(id, custom.map((p, j) => (j === i ? next : p)))}
                              areaOptions={areaOptions}
                              prefix={`w.${id}.${i}`}
                              errors={shown}
                              labelSuffix={` for ${name}${custom.length > 1 ? `, area ${i + 1}` : ''}`}
                            />
                            {custom.length > 1 && (
                              <Button variant="tertiary" size="sm" icon={Trash2} onClick={() => setParts(id, custom.filter((_, j) => j !== i))}>
                                Remove area {i + 1}
                              </Button>
                            )}
                          </div>
                        ))}
                        {open && custom && draft.areaKeys.length > 1 && (
                          <Button
                            variant="tertiary"
                            size="sm"
                            icon={Plus}
                            className="self-start"
                            onClick={() =>
                              setParts(id, [...custom, emptyPart(draft.areaKeys.find((k) => !custom.some((p) => p.areaKey === k)) ?? draft.areaKeys[0])])
                            }
                          >
                            Add another area
                          </Button>
                        )}
                        {open && custom && custom.length > 1 && (
                          <p className="text-caption text-muted">A worker in two areas on one day needs start and end for each, without overlap.</p>
                        )}
                      </li>
                    )
                  })}
              </ul>
            </Card>
          )}
        </Step>

        <Field label="Notes" hint="Optional, e.g. which crew goes where.">
          <TextArea rows={3} value={draft.notes} onChange={(e) => set({ notes: e.target.value })} />
        </Field>
      </div>

      <CopyPlanSheet
        open={sheet === 'copy'}
        plans={campaignPlans}
        onClose={() => setSheet(null)}
        onPick={(plan) => applySource(plan.assignments, `Copied from the plan of ${formatDate(plan.date)}`)}
      />
      <ActualWorkSheet
        open={sheet === 'actual'}
        today={today}
        periods={periods}
        onClose={() => setSheet(null)}
        onPick={(date, ofDay) => applySource(assignmentsFromWork(ofDay, workspace.timezone), `Based on actual work of ${formatDate(date)}`)}
      />
      <BottomSheet
        open={sheet === 'existing'}
        onClose={() => setSheet(null)}
        title={existingDates.length === 1 ? 'This date already has a plan' : `${existingDates.length} dates already have a plan`}
        description="Nothing is overwritten without your choice. Other dates and the source plan stay unchanged."
      >
        <ul className="mb-4 flex flex-col gap-2 text-small">
          {existingDates.map((date) => {
            const before = new Set(existingOn(date).flatMap((p) => p.assignments.filter(visible).map((a) => a.workerId)))
            const after = new Set(draft.workerIds)
            const updated = [...after].filter((id) => before.has(id)).length
            const kept = before.size - updated
            const added = after.size - updated
            return (
              <li key={date} className="rounded-control border border-line p-2.5">
                <b>
                  {weekdayName(date, 'short')} {formatDate(date)}
                </b>{' '}
                · {plural(before.size, 'worker')} planned now
                <span className="block">
                  Merge: {kept} stay, {updated} updated, {added} added.
                </span>
                <span className="block">Replace: the {plural(before.size, 'worker')} planned now are replaced by your {after.size}.</span>
              </li>
            )
          })}
        </ul>
        <div className="flex flex-col gap-2.5">
          <Button block onClick={() => void save('merge')}>
            Merge with existing plans
          </Button>
          <Button block variant="danger" onClick={() => void save('replace')}>
            Replace existing plans
          </Button>
          <Button block variant="tertiary" onClick={() => setSheet(null)}>
            Go back and review
          </Button>
        </div>
      </BottomSheet>
      <ConfirmSheet
        open={sheet === 'discard'}
        title="Discard this plan?"
        consequence="What you entered on this screen is lost. Saved plans are not changed."
        confirmLabel="Discard changes"
        cancelLabel="Keep editing"
        destructive
        onConfirm={() => navigate(backTo)}
        onCancel={() => setSheet(null)}
      />
    </FormScreen>
  )
}
