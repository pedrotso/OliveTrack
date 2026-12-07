import { useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { Plus, Smartphone, Trash2 } from 'lucide-react'
import FormScreen from '../../../components/shell/FormScreen'
import ActionDock from '../../../components/shell/ActionDock'
import { Button, IconButton } from '../../../components/ui/Button'
import { Card } from '../../../components/ui/Card'
import { ConfirmSheet } from '../../../components/ui/ConfirmSheet'
import { ErrorState } from '../../../components/ui/ErrorState'
import { Field } from '../../../components/ui/Field'
import { InlineAlert } from '../../../components/ui/InlineAlert'
import { KeyValueList } from '../../../components/ui/KeyValueList'
import { LoadingState } from '../../../components/ui/LoadingState'
import { Select } from '../../../components/ui/Select'
import { SyncStamp } from '../../../components/ui/SyncStamp'
import { TextArea } from '../../../components/ui/TextArea'
import { TimeInput } from '../../../components/ui/TimeInput'
import { useToast } from '../../../components/ui/toastContext'
import { useRecord, useSaveRecord } from '../../../data/hooks'
import { usePermission, useSession } from '../../../data/session'
import type { TaskType, WorkBreak, WorkPeriod } from '../../../mocks/types'
import { formatDate } from '../../../lib/format'
import type { BreakDraft } from '../lib/proposal'
import { epoch, formatMinutes, formatRange, instantAfter, instantAt, zonedParts } from '../lib/time'
import { useWorkDay, type WorkDay } from '../lib/useWorkDay'
import {
  areaKey,
  areaLabel,
  campaignAreaOptions,
  intervalOf,
  isComplete,
  isTask,
  overlapProblems,
  overlaps,
  parseAreaKey,
  taskLabels,
  taskOptions,
  workedMinutes,
} from '../lib/workModel'

const TITLE = 'Correct work record'

/** Correct (or complete) one confirmed work period (UC-11, FR-036, FR-037). */
export default function WorkCorrectionPage() {
  const { recordId } = useParams()
  const record = useRecord('workPeriods', recordId)
  const period = record.data ?? null
  const day = useWorkDay(period?.date ?? '')

  if (record.isLoading || (period && day.isLoading))
    return (
      <FormScreen title={TITLE} closeTo="/app/work/summary">
        <LoadingState label="Loading the work record…" rows={1} />
      </FormScreen>
    )
  if (record.isError || day.isError)
    return (
      <FormScreen title={TITLE} closeTo="/app/work/summary">
        <ErrorState
          title="Couldn't load the work record"
          action={
            <Button variant="secondary" onClick={() => (record.isError ? void record.refetch() : day.refetch())}>
              Try again
            </Button>
          }
        >
          Nothing was changed.
        </ErrorState>
      </FormScreen>
    )
  if (!period)
    return (
      <FormScreen title={TITLE} closeTo="/app/work/summary">
        <ErrorState title="Work record not found">It may have been removed, for example when the worker was marked absent.</ErrorState>
      </FormScreen>
    )
  return <CorrectionForm key={`${period.id}:${period.revision}`} period={period} day={day} />
}

type Mode = 'correct' | 'complete' | 'readonly'
type Errors = Partial<Record<'area' | 'start' | 'end' | 'breaks' | 'reason' | 'form', string>>

function CorrectionForm({ period, day }: { period: WorkPeriod; day: WorkDay }) {
  const { workspace, user, users } = useSession()
  const tz = workspace.timezone
  const navigate = useNavigate()
  const { showToast } = useToast()
  const save = useSaveRecord('workPeriods')
  const canCorrect = usePermission('work.correct')
  const canRecord = usePermission('work.record')
  const canManageCampaigns = usePermission('campaigns.manage')
  const campaign = day.campaigns.get(period.campaignId) ?? null
  const worker = day.workers.get(period.workerId)
  const closed = campaign?.status === 'closed'
  const summaryTo = `/app/work/summary?date=${period.date}`

  // Completing missing details is part of recording (UC-10 A1); changing confirmed values needs correction rights (UC-11).
  const mode: Mode = closed ? 'readonly' : canCorrect ? 'correct' : canRecord && !isComplete(period) ? 'complete' : 'readonly'
  const locked = (known: boolean) => mode === 'readonly' || (mode === 'complete' && known)

  const original = {
    areaKey: areaKey(period.area),
    task: (period.task ?? '') as TaskType | '',
    start: zonedParts(period.start, tz).time,
    end: period.end ? zonedParts(period.end, tz).time : '',
    breaks: period.breaks.map((b) => ({ start: zonedParts(b.start, tz).time, end: zonedParts(b.end, tz).time })),
  }
  const [form, setForm] = useState(original)
  const [reason, setReason] = useState('')
  const [errors, setErrors] = useState<Errors>({})
  const [reviewing, setReviewing] = useState(false)
  const [confirming, setConfirming] = useState(false)
  const topRef = useRef<HTMLDivElement>(null)
  const toTop = () => requestAnimationFrame(() => topRef.current?.scrollIntoView({ block: 'start' }))

  const areaOptions = campaignAreaOptions(campaign, user, day.lookup)
  if (!areaOptions.some((o) => o.value === original.areaKey)) areaOptions.unshift({ value: original.areaKey, label: areaLabel(period.area, day.lookup) })

  function build(): { next: WorkPeriod | null; errors: Errors } {
    const e: Errors = {}
    const area = parseAreaKey(form.areaKey)
    if (!area) e.area = 'Choose the area.'
    if (!form.start) e.start = 'Enter the start time.'
    else if (form.end && form.end === form.start) e.end = 'The end must be after the start.'
    if (mode === 'correct' && !reason.trim()) e.reason = 'Say why the record is corrected, e.g. "Left at 15:00, not 16:30".'
    if (e.area || e.start || e.end) return { next: null, errors: e }
    const start = instantAt(period.date, form.start, tz)
    const end = form.end ? instantAfter(period.date, form.start, form.end, tz) : null
    const breaks: WorkBreak[] = []
    for (const b of form.breaks) {
      if (!b.start || !b.end || b.start === b.end) {
        e.breaks = 'Each break needs a start and a later end.'
        break
      }
      const wb = { start: instantAfter(period.date, form.start, b.start, tz), end: instantAfter(period.date, form.start, b.end, tz) }
      if (epoch(wb.end) <= epoch(wb.start) || epoch(wb.start) < epoch(start) || (end && epoch(wb.end) > epoch(end))) {
        e.breaks = `The break ${b.start}–${b.end} must be inside the working hours.`
        break
      }
      if (breaks.some((o) => overlaps(intervalOf(o.start, o.end), intervalOf(wb.start, wb.end)))) {
        e.breaks = 'Breaks must not overlap each other.'
        break
      }
      breaks.push(wb)
    }
    const others = day.allPeriods.filter((p) => p.workerId === period.workerId && p.id !== period.id)
    const overlap = overlapProblems([{ start, end }], others, day.lookup, tz)
    if (overlap.length > 0) e.end = overlap[0]
    const next: WorkPeriod = {
      ...period,
      area: area!,
      task: form.task || null,
      start,
      end,
      breaks,
      ...(mode === 'correct' ? { correctedBy: user.id, correctionReason: reason.trim() } : {}),
    }
    const changed = JSON.stringify([next.area, next.task, next.start, next.end, next.breaks]) !== JSON.stringify([period.area, period.task, period.start, period.end, period.breaks])
    if (!changed && Object.keys(e).length === 0) e.form = 'Nothing has changed yet.'
    return { next, errors: e }
  }

  const proposal = reviewing ? build().next : null

  function review() {
    const result = build()
    setErrors(result.errors)
    if (Object.keys(result.errors).length === 0) {
      setReviewing(true)
      toTop()
    }
  }

  async function confirmSave() {
    if (!proposal) return
    try {
      const saved = await save.mutateAsync(proposal)
      const what = mode === 'correct' ? 'Correction saved' : 'Work completed'
      if (saved.sync === 'local') showToast(`${what} on this phone`, { icon: Smartphone })
      else showToast(what)
      navigate(summaryTo)
    } catch {
      setConfirming(false)
      setErrors({ form: "Couldn't save. Your changes are still here: try again." })
    }
  }

  const before = { minutes: isComplete(period) ? workedMinutes(period) : null }
  const after = proposal && isComplete(proposal) ? workedMinutes(proposal) : null
  const hours = (m: number | null) => (m === null ? 'Not counted (incomplete)' : formatMinutes(m))
  const range = (p: WorkPeriod) => formatRange(p.start, p.end, tz)
  const breaksText = (p: WorkPeriod) => (p.breaks.length ? p.breaks.map((b) => formatRange(b.start, b.end, tz)).join(', ') : 'None')

  const context = (
    <>
      <div ref={topRef} className="flex scroll-mt-4 flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <p className="font-bold break-words">{worker?.fullName ?? 'Unknown worker'}</p>
          <p className="text-small text-muted">
            Working date {formatDate(period.date)} · {campaign?.name ?? 'Unknown campaign'}
          </p>
        </div>
        <SyncStamp state={period.sync} />
      </div>
      {period.correctionReason && (
        <p className="text-small text-muted">
          Corrected before{period.correctedBy ? ` by ${users.find((u) => u.id === period.correctedBy)?.name ?? 'a manager'}` : ''}: {period.correctionReason}
        </p>
      )}
      {period.sync === 'review' && (
        <InlineAlert tone="err" title="Needs review">
          <p>
            The server has a different version of this record, or it was changed on two phones. Check the values below with whoever recorded them.
          </p>
          {mode !== 'readonly' && (
            <p className="mt-1">Keep them as they are, or save a correction: it is checked again when it is sent. Nothing is overwritten without your confirmation.</p>
          )}
        </InlineAlert>
      )}
      {(period.sync === 'local' || period.sync === 'sending') && (
        <InlineAlert tone="info">This record is not accepted by the server yet. A correction replaces the values waiting to be sent.</InlineAlert>
      )}
    </>
  )

  if (mode === 'readonly')
    return (
      <FormScreen title={TITLE} closeTo={summaryTo}>
        {context}
        {closed ? (
          <InlineAlert tone="info" title={`${campaign?.name ?? 'The campaign'} is closed`}>
            <p>Work in a closed campaign can't be corrected. The campaign must be reopened first; there is no deadline for corrections.</p>
            {canManageCampaigns && campaign ? (
              <Link to={`/app/campaigns/${campaign.id}/close`} className="mt-1 inline-flex min-h-12 items-center font-bold text-olival-600 underline decoration-2 underline-offset-4">
                Reopen campaign
              </Link>
            ) : (
              <p className="mt-1">Ask the owner to reopen it.</p>
            )}
          </InlineAlert>
        ) : (
          <InlineAlert tone="info" title="You can't change this record">
            {canRecord
              ? 'This period is complete. Correcting confirmed work needs permission to correct work: ask the owner.'
              : 'You can see work records but not change them. Ask the owner for permission.'}
          </InlineAlert>
        )}
        <KeyValueList
          items={[
            { label: 'Area', value: areaLabel(period.area, day.lookup) },
            { label: 'Task', value: period.task ? taskLabels[period.task] : 'Task missing' },
            { label: 'Hours', value: range(period) },
            { label: 'Breaks', value: breaksText(period) },
            { label: 'Worked', value: hours(before.minutes) },
          ]}
        />
      </FormScreen>
    )

  const footer = reviewing ? (
    <ActionDock split>
      <Button variant="secondary" size="lg" onClick={() => setReviewing(false)}>
        Edit
      </Button>
      <Button size="lg" block onClick={() => setConfirming(true)}>
        {mode === 'correct' ? 'Save correction' : 'Save details'}
      </Button>
    </ActionDock>
  ) : (
    <ActionDock>
      <Button size="lg" block onClick={review}>
        Review {mode === 'correct' ? 'correction' : 'changes'}
      </Button>
    </ActionDock>
  )

  const setBreak = (i: number, b: BreakDraft) => setForm((f) => ({ ...f, breaks: f.breaks.map((x, j) => (j === i ? b : x)) }))

  return (
    <FormScreen title={mode === 'correct' ? TITLE : 'Complete work record'} closeTo={summaryTo} footer={footer}>
      {context}
      {errors.form && (
        <InlineAlert tone="err" role="alert">
          {errors.form}
        </InlineAlert>
      )}

      {reviewing && proposal ? (
        <>
          <h2 className="font-display text-section font-bold">Check the change</h2>
          <Card flush>
            <dl className="divide-y divide-line">
              {[
                ['Area', areaLabel(period.area, day.lookup), areaLabel(proposal.area, day.lookup)],
                ['Task', period.task ? taskLabels[period.task] : 'Task missing', proposal.task ? taskLabels[proposal.task] : 'Task missing'],
                ['Hours', range(period), range(proposal)],
                ['Breaks', breaksText(period), breaksText(proposal)],
                ['Worked', hours(before.minutes), hours(after)],
              ].map(([label, from, to]) => (
                <div key={label} className="px-3.5 py-2.5">
                  <dt className="text-caption text-muted">{label}</dt>
                  <dd className="text-small">
                    {from === to ? (
                      <span>{to} (unchanged)</span>
                    ) : (
                      <>
                        <span className="text-muted line-through">{from}</span>
                        <span aria-hidden="true"> → </span>
                        <span className="sr-only"> changes to </span>
                        <span className="font-bold">{to}</span>
                      </>
                    )}
                  </dd>
                </div>
              ))}
            </dl>
          </Card>
          {mode === 'correct' && <p className="text-small">Reason: {reason.trim()}</p>}
          <p className="text-small text-muted">The plan and other workers' records are not changed.</p>
        </>
      ) : (
        <>
          {mode === 'complete' && (
            <InlineAlert tone="info">You can add the missing details. Values already recorded can only be changed with permission to correct work.</InlineAlert>
          )}
          <Field label="Area" error={errors.area}>
            <Select options={areaOptions} value={form.areaKey} disabled={locked(true)} onChange={(v) => setForm((f) => ({ ...f, areaKey: v }))} />
          </Field>
          <Field label="Task" hint={form.task ? undefined : 'Task missing: the period does not count until it has one.'}>
            <Select
              options={taskOptions}
              value={form.task}
              placeholder="Choose a task"
              disabled={locked(period.task !== null)}
              onChange={(v) => setForm((f) => ({ ...f, task: isTask(v) ? v : '' }))}
            />
          </Field>
          <div className="grid grid-cols-1 gap-3 min-[300px]:grid-cols-2">
            <Field label="Start" error={errors.start}>
              <TimeInput value={form.start} disabled={locked(true)} onChange={(v) => setForm((f) => ({ ...f, start: v }))} />
            </Field>
            <Field label="End" error={errors.end} hint={form.end && form.end < form.start ? 'Next day' : form.end ? undefined : 'Hours missing'}>
              <TimeInput value={form.end} disabled={locked(period.end !== null)} onChange={(v) => setForm((f) => ({ ...f, end: v }))} />
            </Field>
          </div>
          <Field label="Breaks" group error={errors.breaks} hint="Taken off worked hours.">
            <div className="flex flex-col gap-2">
              {form.breaks.length === 0 && <p className="text-small text-muted">No breaks recorded.</p>}
              {form.breaks.map((b, i) => (
                <div key={i} className="flex items-center gap-2">
                  <div className="grid min-w-0 flex-1 grid-cols-1 gap-2 min-[300px]:grid-cols-2">
                    <TimeInput aria-label={`Break ${i + 1} start`} value={b.start} disabled={locked(i < period.breaks.length)} onChange={(v) => setBreak(i, { ...b, start: v })} />
                    <TimeInput aria-label={`Break ${i + 1} end`} value={b.end} disabled={locked(i < period.breaks.length)} onChange={(v) => setBreak(i, { ...b, end: v })} />
                  </div>
                  {!locked(i < period.breaks.length) && (
                    <IconButton icon={Trash2} label={`Remove break ${i + 1}`} onClick={() => setForm((f) => ({ ...f, breaks: f.breaks.filter((_, j) => j !== i) }))} />
                  )}
                </div>
              ))}
              <Button variant="secondary" size="sm" icon={Plus} className="self-start" onClick={() => setForm((f) => ({ ...f, breaks: [...f.breaks, { start: '', end: '' }] }))}>
                Add break
              </Button>
            </div>
          </Field>
          {mode === 'correct' && (
            <Field label="Reason for the correction" required error={errors.reason}>
              <TextArea value={reason} rows={3} onChange={(e) => setReason(e.target.value)} />
            </Field>
          )}
        </>
      )}

      <ConfirmSheet
        open={confirming}
        title={mode === 'correct' ? 'Save this correction?' : 'Save the missing details?'}
        consequence={`${worker?.fullName ?? 'The worker'}'s work on ${formatDate(period.date)} changes to ${proposal ? range(proposal) : ''}; worked hours ${hours(before.minutes)} → ${hours(after)}. The day's totals change with it. ${
          period.sync === 'accepted' ? 'It is checked again by the server when sent.' : 'It is sent with the other changes from this phone.'
        }`}
        confirmLabel={mode === 'correct' ? 'Yes, save correction' : 'Yes, save details'}
        cancelLabel="Keep checking"
        busy={save.isPending}
        onConfirm={() => void confirmSave()}
        onCancel={() => setConfirming(false)}
      />
    </FormScreen>
  )
}
