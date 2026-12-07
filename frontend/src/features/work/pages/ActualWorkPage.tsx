import { useRef, useState, type ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import { AlertTriangle, Moon, SlidersHorizontal, Smartphone, UserPlus } from 'lucide-react'
import FormScreen from '../../../components/shell/FormScreen'
import ActionDock from '../../../components/shell/ActionDock'
import { useCurrentCampaign } from '../../../components/shell/currentCampaignContext'
import { Button, ButtonLink } from '../../../components/ui/Button'
import { Card } from '../../../components/ui/Card'
import { Checkbox } from '../../../components/ui/Checkbox'
import { ErrorState } from '../../../components/ui/ErrorState'
import { Field } from '../../../components/ui/Field'
import { InlineAlert } from '../../../components/ui/InlineAlert'
import { LoadingState } from '../../../components/ui/LoadingState'
import { Select } from '../../../components/ui/Select'
import { TimeInput } from '../../../components/ui/TimeInput'
import { useToast } from '../../../components/ui/toastContext'
import { useSaveRecord } from '../../../data/hooks'
import { usePermission, useSession } from '../../../data/session'
import type { Campaign, ID, ISODate, WorkPeriod } from '../../../mocks/types'
import { formatDate } from '../../../lib/format'
import { newId } from '../../../lib/ids'
import { AddWorkerSheet } from '../components/AddWorkerSheet'
import { AdjustSheet } from '../components/AdjustSheet'
import { CampaignNotice } from '../components/CampaignNotice'
import { workBlockReason } from '../lib/campaignState'
import { WorkDateField } from '../components/WorkDateField'
import { workerMeta } from '../lib/describe'
import {
  defaultSelection,
  draftKey,
  groupProblems,
  initialDraft,
  proposeFor,
  readDraft,
  writeDraft,
  type Step,
  type WorkDraft,
  type WorkerProposal,
} from '../lib/proposal'
import { formatMinutes, formatRange, nowIso, zonedParts } from '../lib/time'
import { useAttendanceDecisions } from '../lib/useAttendanceDecisions'
import { useWorkDate } from '../lib/useWorkDate'
import { useWorkDay, type DayWorker, type WorkDay } from '../lib/useWorkDay'
import { areaKey, areaLabel, areaShort, campaignAreaOptions, isTask, parseAreaKey, taskLabels, taskOptions } from '../lib/workModel'

const TITLE = 'Record actual work'
const stepNames: Record<Step, string> = { 1: 'Who worked', 2: 'Area, task and hours', 3: 'Individual differences', 4: 'Review and confirm' }

/** Group entry of actual work for one working date (UC-10, USA-02). */
export default function ActualWorkPage() {
  const canRecord = usePermission('work.record')
  const { campaign } = useCurrentCampaign()
  const { date, today, future, setDate } = useWorkDate()
  const day = useWorkDay(date)
  const dateField = <WorkDateField date={date} today={today} onChange={setDate} future={future} />

  if (!canRecord)
    return (
      <FormScreen title={TITLE} closeTo="/app">
        <InlineAlert tone="info" title="You can't record work">
          Recording attendance and actual work needs permission from the owner. You can still see the daily summary.
        </InlineAlert>
        <ButtonLink to="/app/work/summary" variant="secondary">
          View daily summary
        </ButtonLink>
      </FormScreen>
    )
  if (future || workBlockReason(campaign, date) || !campaign)
    return (
      <FormScreen title={TITLE} closeTo="/app">
        {dateField}
        <CampaignNotice campaign={campaign} date={date} />
      </FormScreen>
    )
  if (day.isLoading)
    return (
      <FormScreen title={TITLE} closeTo="/app">
        <LoadingState label="Loading workers and areas…" />
      </FormScreen>
    )
  if (day.isError)
    return (
      <FormScreen title={TITLE} closeTo="/app">
        <ErrorState title="Couldn't load workers and areas" action={<Button variant="secondary" onClick={day.refetch}>Try again</Button>}>
          Nothing was lost. Your entry is kept on this phone.
        </ErrorState>
      </FormScreen>
    )
  return <EntryFlow key={`${date}|${campaign.id}`} date={date} today={today} setDate={setDate} campaign={campaign} day={day} />
}

interface EntryFlowProps {
  date: ISODate
  today: ISODate
  setDate: (date: string) => void
  campaign: Campaign
  day: WorkDay
}

function EntryFlow({ date, today, setDate, campaign, day }: EntryFlowProps) {
  const { workspace, user } = useSession()
  const tz = workspace.timezone
  const navigate = useNavigate()
  const { showToast } = useToast()
  const save = useSaveRecord('workPeriods')
  const decisions = useAttendanceDecisions(date, day.campaigns)
  const areaOptions = campaignAreaOptions(campaign, user, day.lookup)
  const areaKeys = areaOptions.map((o) => o.value)
  const key = draftKey(workspace.id, date)

  const [restored, setRestored] = useState(() => readDraft(key) !== null)
  const [draft, setDraftState] = useState<WorkDraft>(
    () => readDraft(key) ?? initialDraft(day.rows, defaultSelection(day.rows, (r) => r.status), areaKeys),
  )
  const [showErrors, setShowErrors] = useState(false)
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)
  const [savedNote, setSavedNote] = useState<string | null>(null)
  const [adjusting, setAdjusting] = useState<DayWorker | null>(null)
  const [adding, setAdding] = useState(false)

  const setDraft = (update: (d: WorkDraft) => WorkDraft) =>
    setDraftState((current) => {
      const next = update(current)
      writeDraft(key, next)
      return next
    })
  const topRef = useRef<HTMLParagraphElement>(null)
  const goTo = (step: Step) => {
    setShowErrors(false)
    setSaveError(null)
    setDraft((d) => ({ ...d, step }))
    requestAnimationFrame(() => topRef.current?.scrollIntoView({ block: 'start' }))
  }

  const presentRows = day.rows.filter((r) => decisions.statusOf(r) === 'present')
  const awaitingRows = day.rows.filter((r) => decisions.statusOf(r) === 'awaiting')
  const absentCount = day.rows.filter((r) => decisions.statusOf(r) === 'absent').length
  const selectedRows = presentRows.filter((r) => draft.selected.includes(r.worker.id))
  const ctx = { date, campaignId: campaign.id, timeZone: tz, lookup: day.lookup, allPeriods: day.allPeriods }
  const proposals = selectedRows.map((r) => proposeFor(r, draft, ctx))
  const blocking = proposals.filter((p) => p.errors.length > 0)
  const group = groupProblems(draft, date, tz)
  const groupArea = parseAreaKey(draft.areaKey)

  const toggle = (ids: ID[], on: boolean) =>
    setDraft((d) => ({ ...d, selected: on ? [...new Set([...d.selected, ...ids])] : d.selected.filter((id) => !ids.includes(id)) }))

  function startAgain() {
    writeDraft(key, null)
    setRestored(false)
    setShowErrors(false)
    setDraftState(initialDraft(day.rows, defaultSelection(day.rows, decisions.statusOf), areaKeys))
  }

  function next() {
    if (draft.step === 1) {
      if (selectedRows.length === 0) return setShowErrors(true)
      return goTo(2)
    }
    if (draft.step === 2) {
      if (Object.keys(group).length > 0) return setShowErrors(true)
      return goTo(3)
    }
    if (draft.step === 3) return goTo(4)
    void confirm()
  }

  async function confirm() {
    if (blocking.length > 0) {
      setSaveError(`Fix the ${blocking.length === 1 ? 'problem' : 'problems'} below before confirming. Nothing was saved.`)
      return
    }
    setSaving(true)
    setSaveError(null)
    const ids = { ...draft.ids }
    for (const p of proposals) for (const period of p.periods) if (!period.replaces) ids[period.key] ??= newId()
    setDraft((d) => ({ ...d, ids }))
    let local = false
    try {
      for (const p of proposals) {
        for (const period of p.periods) {
          if (!period.start || !period.area) continue
          const fields = { area: period.area, task: period.task, start: period.start, end: period.end, breaks: period.breaks }
          const record: WorkPeriod = period.replaces
            ? { ...period.replaces, ...fields }
            : {
                id: ids[period.key],
                workspaceId: workspace.id,
                revision: 0,
                sync: 'local',
                updatedAt: nowIso(),
                campaignId: campaign.id,
                workerId: p.row.worker.id,
                date,
                ...fields,
                correctedBy: null,
                correctionReason: null,
              }
          const saved = await save.mutateAsync(record)
          local ||= saved.sync === 'local'
        }
      }
    } catch {
      setSaving(false)
      setSaveError("Couldn't save the work. Your entry is kept: try again. Periods already saved are not duplicated.")
      return
    }
    setSaving(false)
    showToast(local ? 'Work saved on this phone' : 'Work saved', local ? { icon: Smartphone } : undefined)
    writeDraft(key, null)
    setRestored(false)
    const done = new Set(draft.selected)
    const remaining = presentRows.filter((r) => !done.has(r.worker.id) && !r.periods.some((x) => x.end && x.task)).map((r) => r.worker.id)
    if (remaining.length === 0) {
      navigate(`/app/work/summary${date === today ? '' : `?date=${date}`}`)
      return
    }
    setSavedNote(
      `Work saved for ${proposals.length} ${proposals.length === 1 ? 'worker' : 'workers'}. ${remaining.length} present ${remaining.length === 1 ? 'worker has' : 'workers have'} no work recorded yet: they are selected below for the next group.`,
    )
    setShowErrors(false)
    setDraftState(initialDraft(day.rows, remaining, areaKeys))
  }

  const primaryLabel = draft.step === 4 ? 'Confirm work' : draft.step === 3 ? 'Review' : 'Next'
  const footer = (
    <ActionDock split={draft.step > 1}>
      {draft.step > 1 && (
        <Button variant="secondary" size="lg" disabled={saving} onClick={() => goTo((draft.step - 1) as Step)}>
          Back
        </Button>
      )}
      <Button size="lg" block loading={saving} onClick={next}>
        {primaryLabel}
      </Button>
    </ActionDock>
  )

  return (
    <FormScreen title={TITLE} closeTo="/app" footer={footer}>
      <p ref={topRef} className="scroll-mt-4 text-small text-muted">
        Step {draft.step} of 4 · <span className="font-bold text-ink">{stepNames[draft.step]}</span> · {formatDate(date)}
      </p>
      {savedNote && (
        <InlineAlert tone="ok" role="status">
          {savedNote}
        </InlineAlert>
      )}
      {restored && (
        <InlineAlert tone="info" title="Your unsaved entry is back">
          <p>It was kept on this phone. Continue, or start again from the plan.</p>
          <Button variant="tertiary" size="sm" className="mt-1 -ml-2.5" onClick={startAgain}>
            Start again
          </Button>
        </InlineAlert>
      )}

      {draft.step === 1 && (
        <StepWorkers
          date={date}
          today={today}
          setDate={setDate}
          day={day}
          presentRows={presentRows}
          awaitingRows={awaitingRows}
          absentCount={absentCount}
          draft={draft}
          toggle={toggle}
          error={showErrors && selectedRows.length === 0 ? 'Choose at least one present worker.' : null}
          onMarkPresent={(row) => {
            void decisions.decide(row, 'present')
            toggle([row.worker.id], true)
          }}
          canMark={(row) => decisions.ruleFor(row).allowed}
          onAdd={() => setAdding(true)}
        />
      )}

      {draft.step === 2 && (
        <>
          <Field label="Area" required error={showErrors ? group.area : null} hint={areaOptions.length === 0 ? 'No area of this campaign is within your properties.' : undefined}>
            <Select options={areaOptions} value={draft.areaKey} placeholder="Choose an area" onChange={(v) => setDraft((d) => ({ ...d, areaKey: v }))} />
          </Field>
          <Field label="Task" hint="The task done today. Machinery skills on a profile don't set it. Leave empty only if not known: the work is saved as incomplete.">
            <Select options={taskOptions} value={draft.task} placeholder="Choose a task" onChange={(v) => setDraft((d) => ({ ...d, task: isTask(v) ? v : '' }))} />
          </Field>
          <div className="grid grid-cols-1 gap-3 min-[300px]:grid-cols-2">
            <Field label="Start" required error={showErrors ? group.start : null}>
              <TimeInput value={draft.start} onChange={(v) => setDraft((d) => ({ ...d, start: v }))} />
            </Field>
            <Field label="End" error={showErrors ? group.end : null} hint={draft.end ? undefined : 'Empty: hours stay incomplete'}>
              <TimeInput value={draft.end} onChange={(v) => setDraft((d) => ({ ...d, end: v }))} />
            </Field>
          </div>
          {draft.start && draft.end && draft.end < draft.start && (
            <InlineAlert tone="info" icon={Moon}>
              Ends the next day. The working date stays {formatDate(date)}, the day it started.
            </InlineAlert>
          )}
          <PlanHint rows={selectedRows} />
          <Checkbox
            checked={draft.groupBreak !== null}
            onChange={(on) => setDraft((d) => ({ ...d, groupBreak: on ? { start: '', end: '' } : null }))}
            label="Group break"
          />
          {draft.groupBreak && (
            <Field label="Break for everyone" group error={showErrors ? group.break : null} hint="Taken off worked hours. Planned breaks are not added by themselves.">
              <div className="grid grid-cols-1 gap-3 min-[300px]:grid-cols-2">
                <TimeInput aria-label="Break start" value={draft.groupBreak.start} onChange={(v) => setDraft((d) => ({ ...d, groupBreak: { start: v, end: d.groupBreak?.end ?? '' } }))} />
                <TimeInput aria-label="Break end" value={draft.groupBreak.end} onChange={(v) => setDraft((d) => ({ ...d, groupBreak: { start: d.groupBreak?.start ?? '', end: v } }))} />
              </div>
            </Field>
          )}
        </>
      )}

      {draft.step === 3 && (
        <>
          <p className="text-small">
            Everyone gets {groupArea ? areaShort(groupArea, day.lookup) : 'no area yet'},{' '}
            {draft.task ? taskLabels[draft.task].toLowerCase() : 'no task yet'}, {draft.start}–{draft.end || 'end missing'}
            {draft.groupBreak ? `, break ${draft.groupBreak.start}–${draft.groupBreak.end}` : ''}. Adjust anyone whose day was different.
          </p>
          <ul className="flex flex-col gap-2.5">
            {proposals.map((p) => (
              <li key={p.row.worker.id}>
                <Card className="flex flex-col gap-2 px-3.5 py-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-bold break-words">{p.row.worker.fullName}</p>
                      <p className="text-caption text-muted">{p.adjusted ? 'Adjusted · ' : ''}{periodLine(p, tz)}</p>
                    </div>
                    <Button variant="secondary" size="sm" icon={SlidersHorizontal} onClick={() => setAdjusting(p.row)}>
                      Adjust
                    </Button>
                  </div>
                  <Problems errors={p.errors} />
                </Card>
              </li>
            ))}
          </ul>
        </>
      )}

      {draft.step === 4 && (
        <Review proposals={proposals} tz={tz} day={day} saveError={saveError} date={date} onFix={() => goTo(3)} />
      )}

      {adjusting && (
        <AdjustSheet
          open
          name={adjusting.worker.fullName}
          draft={draft}
          current={draft.adjustments[adjusting.worker.id]}
          areaOptions={areaOptions.filter((o) => o.value !== draft.areaKey)}
          onClose={() => setAdjusting(null)}
          onApply={(adjustment) => {
            const id = adjusting.worker.id
            setDraft((d) => {
              const adjustments = { ...d.adjustments }
              if (adjustment) adjustments[id] = adjustment
              else delete adjustments[id]
              return { ...d, adjustments }
            })
            setAdjusting(null)
          }}
        />
      )}
      <AddWorkerSheet
        open={adding}
        onClose={() => setAdding(false)}
        workers={day.others}
        date={date}
        onPick={(worker) => {
          setAdding(false)
          void decisions.decide({ worker, attendance: null, status: 'awaiting', planned: [], periods: [] }, 'present')
          toggle([worker.id], true)
        }}
      />
      {decisions.sheet}
    </FormScreen>
  )
}

function periodLine(p: WorkerProposal, tz: string): string {
  return p.periods
    .map((x) => (x.start ? formatRange(x.start, x.end, tz) : 'start missing'))
    .concat(p.periods.flatMap((x) => x.breaks).map((b) => `break ${formatRange(b.start, b.end, tz)}`))
    .join(' · ')
}

function Problems({ errors }: { errors: string[] }) {
  if (errors.length === 0) return null
  return (
    <ul className="flex flex-col gap-1">
      {errors.map((e) => (
        <li key={e} className="flex items-start gap-1.5 text-small font-bold text-err">
          <AlertTriangle aria-hidden="true" className="mt-0.5 size-[18px] shrink-0" />
          {e}
        </li>
      ))}
    </ul>
  )
}

function PlanHint({ rows }: { rows: DayWorker[] }) {
  const planned = rows.flatMap((r) => r.planned)
  const breaks = [...new Set(planned.map((a) => a.breakMinutes).filter((m): m is number => m !== null && m > 0))]
  if (planned.length === 0) return <p className="text-small text-muted">No plan for these workers: enter what was actually done.</p>
  return (
    <p className="text-small text-muted">
      Proposed from the plan; check it against what was actually done.
      {breaks.length > 0 && ` Planned break: ${breaks.map((m) => `${m} min`).join(' or ')}, not added unless you record it.`}
    </p>
  )
}

interface StepWorkersProps {
  date: ISODate
  today: ISODate
  setDate: (date: string) => void
  day: WorkDay
  presentRows: DayWorker[]
  awaitingRows: DayWorker[]
  absentCount: number
  draft: WorkDraft
  toggle: (ids: ID[], on: boolean) => void
  error: string | null
  onMarkPresent: (row: DayWorker) => void
  canMark: (row: DayWorker) => boolean
  onAdd: () => void
}

function StepWorkers({ date, today, setDate, day, presentRows, awaitingRows, absentCount, draft, toggle, error, onMarkPresent, canMark, onAdd }: StepWorkersProps) {
  const { workspace } = useSession()
  const selected = presentRows.filter((r) => draft.selected.includes(r.worker.id))
  // Grouped by planned area, so a crew is selected with one tap.
  const groups = new Map<string, { label: string; rows: DayWorker[] }>()
  for (const row of presentRows) {
    const first = row.planned[0]
    const k = first ? areaKey(first.area) : 'none'
    const label = first ? `Planned at ${areaShort(first.area, day.lookup)}` : 'Not planned'
    groups.set(k, { label, rows: [...(groups.get(k)?.rows ?? []), row] })
  }
  const allIds = presentRows.map((r) => r.worker.id)

  return (
    <>
      <WorkDateField date={date} today={today} onChange={setDate} />
      <div className="flex flex-wrap items-center justify-between gap-x-3">
        <h2 className="font-display text-[19px] font-bold">
          Present ({selected.length} of {presentRows.length} selected)
        </h2>
        {presentRows.length > 0 && (
          <Button variant="tertiary" size="sm" onClick={() => toggle(allIds, selected.length < presentRows.length)}>
            {selected.length < presentRows.length ? 'Select all' : 'Clear all'}
          </Button>
        )}
      </div>
      {error && (
        <InlineAlert tone="err" role="alert">
          {error}
        </InlineAlert>
      )}
      {presentRows.length === 0 && <p className="text-small text-muted">Nobody is marked present yet. Mark workers present below, or add a worker who came.</p>}
      {[...groups.entries()].map(([k, g]) => {
        const ids = g.rows.map((r) => r.worker.id)
        const all = ids.every((id) => draft.selected.includes(id))
        return (
          <section key={k} aria-label={g.label} className="flex flex-col">
            <div className="flex flex-wrap items-center justify-between gap-x-3">
              <h3 className="text-small font-bold text-muted">
                {g.label} ({g.rows.length})
              </h3>
              <Button variant="tertiary" size="sm" onClick={() => toggle(ids, !all)}>
                {all ? 'Clear these' : 'Select these'}
              </Button>
            </div>
            <Card className="flex flex-col divide-y divide-line px-3.5 py-1">
              {g.rows.map((row) => (
                <Checkbox
                  key={row.worker.id}
                  checked={draft.selected.includes(row.worker.id)}
                  onChange={(on) => toggle([row.worker.id], on)}
                  className="py-1.5"
                  label={
                    <span className="flex flex-col">
                      <span>{row.worker.fullName}</span>
                      <span className="text-caption font-normal text-muted">{workerMeta(row, day.lookup, workspace.timezone)}</span>
                    </span>
                  }
                />
              ))}
            </Card>
          </section>
        )
      })}

      {awaitingRows.length > 0 && (
        <section aria-labelledby="awaiting" className="flex flex-col gap-2">
          <h2 id="awaiting" className="font-display text-[19px] font-bold">
            Still to confirm ({awaitingRows.length})
          </h2>
          <p className="text-small text-muted">Work can only be recorded for present workers.</p>
          <Card flush>
            <ul className="divide-y divide-line">
              {awaitingRows.map((row) => (
                <li key={row.worker.id} className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2">
                  <span className="min-w-0 font-bold break-words">{row.worker.fullName}</span>
                  {canMark(row) && (
                    <Button variant="secondary" size="sm" onClick={() => onMarkPresent(row)}>
                      Mark present
                    </Button>
                  )}
                </li>
              ))}
            </ul>
          </Card>
        </section>
      )}
      {absentCount > 0 && (
        <p className="text-small text-muted">
          {absentCount} absent {absentCount === 1 ? 'worker is' : 'workers are'} not listed.
        </p>
      )}
      <Button variant="secondary" icon={UserPlus} block onClick={onAdd}>
        Add a worker who wasn't planned
      </Button>
    </>
  )
}

interface ReviewProps {
  proposals: WorkerProposal[]
  tz: string
  day: WorkDay
  date: ISODate
  saveError: string | null
  onFix: () => void
}

/** Per worker: area, task, periods, breaks and worked hours, with missing details named (UC-10 step 9, USA-03). */
function Review({ proposals, tz, day, date, saveError, onFix }: ReviewProps) {
  const blocking = proposals.filter((p) => p.errors.length > 0)
  const incomplete = proposals.filter((p) => p.warnings.length > 0)
  const total = proposals.reduce((sum, p) => sum + (p.minutes ?? 0), 0)

  return (
    <>
      <Card className="flex flex-col gap-1 px-3.5 py-3">
        <p className="font-display text-[26px] leading-tight font-bold tabular">{formatMinutes(total)}</p>
        <p className="text-caption text-muted">
          worked by {proposals.length} {proposals.length === 1 ? 'worker' : 'workers'} on {formatDate(date)} · breaks taken off · incomplete periods not counted
        </p>
      </Card>
      {saveError && (
        <InlineAlert tone="err" role="alert" title="Not saved">
          {saveError}
        </InlineAlert>
      )}
      {blocking.length > 0 && (
        <InlineAlert tone="err" title={`${blocking.length} ${blocking.length === 1 ? 'worker needs' : 'workers need'} a fix`}>
          <p>Overlapping or invalid times can't be confirmed.</p>
          <Button variant="tertiary" size="sm" className="mt-1 -ml-2.5" onClick={onFix}>
            Fix individual differences
          </Button>
        </InlineAlert>
      )}
      {incomplete.length > 0 && (
        <InlineAlert tone="warn" title={`${incomplete.length} ${incomplete.length === 1 ? 'worker has' : 'workers have'} missing details`}>
          They are saved as incomplete and don't count as worked hours until completed.
        </InlineAlert>
      )}
      <ul className="flex flex-col gap-2.5">
        {proposals.map((p) => (
          <li key={p.row.worker.id}>
            <Card className="flex flex-col gap-2 px-3.5 py-3">
              <div className="flex flex-wrap items-baseline justify-between gap-x-3">
                <p className="font-bold break-words">{p.row.worker.fullName}</p>
                <p className="font-display text-[20px] font-bold tabular">{p.minutes === null ? <span className="font-body text-small text-muted">Not counted</span> : formatMinutes(p.minutes)}</p>
              </div>
              {p.periods.map((x) => {
                const crosses = x.start && x.end && zonedParts(x.start, tz).date !== zonedParts(x.end, tz).date
                return (
                  <div key={x.key} className="flex flex-col gap-0.5 border-l-4 border-olival-200 pl-2.5 text-small">
                    <p className="font-bold">{x.area ? areaLabel(x.area, day.lookup) : 'Area missing'}</p>
                    <p>
                      {x.task ? taskLabels[x.task] : <Flag>Task missing</Flag>} ·{' '}
                      {x.start ? <span className="tabular">{formatRange(x.start, x.end, tz).replace(' – end missing', '')}</span> : 'Start missing'}
                      {x.start && !x.end && (
                        <>
                          {' '}
                          <Flag>Hours missing</Flag>
                        </>
                      )}
                    </p>
                    {crosses && <p className="text-muted">Crosses midnight · working date {formatDate(date)}</p>}
                    {x.breaks.map((b) => (
                      <p key={b.start} className="text-muted">
                        Break {formatRange(b.start, b.end, tz)} (not counted)
                      </p>
                    ))}
                    {x.replaces && <p className="text-muted">Completes the period started at {zonedParts(x.replaces.start, tz).time}</p>}
                  </div>
                )
              })}
              <Problems errors={p.errors} />
            </Card>
          </li>
        ))}
      </ul>
    </>
  )
}

function Flag({ children }: { children: ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1 rounded-lg border-2 border-warn bg-warn-bg px-1.5 text-caption font-bold text-warn">
      <AlertTriangle aria-hidden="true" className="size-3.5 shrink-0" />
      {children}
    </span>
  )
}
