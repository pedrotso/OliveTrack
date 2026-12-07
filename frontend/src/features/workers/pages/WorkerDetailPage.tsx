import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useQueryClient } from '@tanstack/react-query'
import { AlertTriangle, CloudOff, Pencil, Phone, Smartphone, Trash2, UserCheck, UserX } from 'lucide-react'
import PageHeader from '../../../components/shell/PageHeader'
import { Avatar } from '../../../components/ui/Avatar'
import { Button, ButtonLink, IconButton } from '../../../components/ui/Button'
import { Card } from '../../../components/ui/Card'
import { ConfirmSheet } from '../../../components/ui/ConfirmSheet'
import { ErrorState } from '../../../components/ui/ErrorState'
import { InlineAlert } from '../../../components/ui/InlineAlert'
import { KeyValueList } from '../../../components/ui/KeyValueList'
import { LoadingState } from '../../../components/ui/LoadingState'
import { SyncStamp } from '../../../components/ui/SyncStamp'
import { useToast } from '../../../components/ui/toastContext'
import { useList, useRecord, useRemoveRecord, useSaveRecord } from '../../../data/hooks'
import { queryKeys } from '../../../data/queryKeys'
import { usePermission, useSession } from '../../../data/session'
import { formatDateTime } from '../../../lib/format'
import type { Worker } from '../../../mocks/types'
import { WorkerActivity } from '../components/WorkerActivity'
import { findPossibleDuplicates, duplicateReasonLabels } from '../lib/duplicates'
import { countryName, documentTypeLabels, firstName, telHref } from '../lib/workerText'

/** Worker profile (UC-07 step 1, A4–A6, A8, A9). */
export default function WorkerDetailPage() {
  const { workerId } = useParams()
  const record = useRecord('workers', workerId)

  if (record.isPending) {
    return (
      <>
        <PageHeader title="Worker" />
        <LoadingState label="Loading worker…" rows={2} />
      </>
    )
  }
  if (record.isError || !record.data) {
    return (
      <>
        <PageHeader title="Worker" />
        <ErrorState
          title={record.isError ? "Couldn't load this worker" : 'Worker not found'}
          action={
            record.isError ? (
              <Button variant="secondary" onClick={() => record.refetch()}>
                Try again
              </Button>
            ) : (
              <ButtonLink to="/app/workers" variant="secondary">
                Back to workers
              </ButtonLink>
            )
          }
        >
          {record.isError
            ? 'The profile is not available right now.'
            : 'This profile is not stored on this phone. It may have been deleted, or it has not reached this phone yet.'}
        </ErrorState>
      </>
    )
  }
  return <WorkerProfile worker={record.data} />
}

function WorkerProfile({ worker }: { worker: Worker }) {
  const canManage = usePermission('workers.manage')
  const workers = useList('workers')
  const reviewMatches = worker.sync === 'review' ? findPossibleDuplicates(worker, workers.data ?? [], worker.id) : []

  return (
    <>
      <PageHeader
        title="Worker"
        actions={canManage && <EditLink worker={worker} />}
      />

      <div className="flex items-center gap-3">
        <Avatar name={worker.fullName} />
        <div className="min-w-0">
          <h2 className="font-display text-title font-bold break-words">{worker.fullName}</h2>
          <div className="mt-1 flex flex-wrap items-center gap-2">
            <span
              className={`inline-flex items-center gap-1.5 rounded-md border-2 px-2 py-0.5 text-caption font-bold ${
                worker.active ? 'border-olival-600 text-olival-700' : 'border-ink bg-ink text-white'
              }`}
            >
              {worker.active ? <UserCheck aria-hidden="true" className="size-[15px]" /> : <UserX aria-hidden="true" className="size-[15px]" />}
              {worker.active ? 'Active' : 'Inactive'}
            </span>
            <SyncStamp state={worker.sync} />
          </div>
        </div>
      </div>

      {worker.sync === 'local' && (
        <InlineAlert tone="info" icon={Smartphone} title="Only on this phone">
          It will be sent when you're back online. You can already pick {firstName(worker.fullName)} for attendance, work and driving.
        </InlineAlert>
      )}
      {worker.sync === 'review' && (
        <InlineAlert tone="err" icon={AlertTriangle} title="Needs review">
          The server could not accept this profile as it is.
          {reviewMatches.length > 0 && (
            <>
              {' '}
              Possible duplicate of{' '}
              {reviewMatches.map((m, i) => (
                <span key={m.worker.id}>
                  {i > 0 && ', '}
                  <Link to={`/app/workers/${m.worker.id}`} className="font-bold text-ink underline">
                    {m.worker.fullName}
                  </Link>{' '}
                  ({m.reasons.map((r) => duplicateReasonLabels[r].toLowerCase()).join(', ')})
                </span>
              ))}
              .
            </>
          )}{' '}
          Work recorded for both is kept.
        </InlineAlert>
      )}
      {!worker.active && (
        <InlineAlert tone="warn" icon={UserX} title="Inactive">
          {firstName(worker.fullName)} can't be picked for new plans or work. Past records are kept.
        </InlineAlert>
      )}

      <section aria-labelledby="contact-title" className="flex flex-col gap-2">
        <h2 id="contact-title" className="font-display text-section font-bold">
          Contact
        </h2>
        <Card>
          {worker.phone ? (
            <a
              href={telHref(worker.phone)}
              className="-m-1 flex min-h-12 items-center gap-3 rounded-control p-1 font-bold text-olival-700 underline decoration-2 underline-offset-4"
            >
              <Phone aria-hidden="true" className="size-5 shrink-0" />
              <span>
                <span className="sr-only">Call </span>
                <span className="font-display text-body tabular">{worker.phone}</span>
              </span>
            </a>
          ) : (
            <p className="text-muted">No phone recorded</p>
          )}
        </Card>
      </section>

      <section aria-labelledby="id-title" className="flex flex-col gap-2">
        <h2 id="id-title" className="font-display text-section font-bold">
          Identification
        </h2>
        <KeyValueList
          items={[
            { label: 'Document type', value: worker.idDocumentType ? documentTypeLabels[worker.idDocumentType] : 'No document recorded' },
            { label: 'Document number', value: worker.idNumber ? <span className="break-all">{worker.idNumber}</span> : 'Not recorded' },
            { label: 'Issuing country', value: countryName(worker.country) ?? 'Not recorded' },
            { label: 'Last changed', value: formatDateTime(worker.updatedAt) },
          ]}
        />
        <p className="text-small text-muted">Recorded as given. The app doesn't verify documents.</p>
      </section>

      <section aria-labelledby="cap-title" className="flex flex-col gap-2">
        <h2 id="cap-title" className="font-display text-section font-bold">
          Capabilities
        </h2>
        <KeyValueList
          items={[
            { label: 'Can drive', value: worker.isDriver ? 'Yes' : 'No' },
            { label: 'Operates machinery', value: worker.canOperateMachinery ? 'Yes' : 'No' },
          ]}
        />
      </section>

      <WorkerActivity worker={worker} />

      {canManage ? (
        <ManageWorker worker={worker} />
      ) : (
        <p className="text-small text-muted">You can view this profile. Changing it needs the “Manage workers” permission.</p>
      )}
    </>
  )
}

function EditLink({ worker }: { worker: Worker }) {
  const navigate = useNavigate()
  return <IconButton icon={Pencil} label={`Edit ${worker.fullName}`} onClick={() => navigate(`/app/workers/${worker.id}/edit`)} />
}

const today = () => {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`

/** Inactivate / reactivate (A5) and delete (A6). All need a connection (BR-013). */
function ManageWorker({ worker }: { worker: Worker }) {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const { showToast } = useToast()
  const { online, workspace } = useSession()
  const save = useSaveRecord('workers')
  const remove = useRemoveRecord('workers')
  const plans = useList('plans')
  const attendance = useList('attendance')
  const periods = useList('workPeriods')
  const deliveries = useList('deliveries')
  const [sheet, setSheet] = useState<'status' | 'delete' | null>(null)
  const [failure, setFailure] = useState<string | null>(null)

  const name = firstName(worker.fullName)
  const planDates = (plans.data ?? []).filter((p) => p.assignments.some((a) => a.workerId === worker.id)).map((p) => p.date)
  const futurePlans = planDates.filter((d) => d >= today()).length
  const counts = {
    plans: planDates.length,
    attendance: (attendance.data ?? []).filter((a) => a.workerId === worker.id).length,
    work: (periods.data ?? []).filter((p) => p.workerId === worker.id).length,
    trips: (deliveries.data ?? []).filter((d) => d.driverWorkerId === worker.id).length,
  }
  const linksKnown = plans.isSuccess && attendance.isSuccess && periods.isSuccess && deliveries.isSuccess
  const linked = [
    counts.plans && plural(counts.plans, 'plan', 'plans'),
    counts.attendance && plural(counts.attendance, 'attendance record', 'attendance records'),
    counts.work && plural(counts.work, 'work period', 'work periods'),
    counts.trips && plural(counts.trips, 'trip as driver', 'trips as driver'),
  ].filter(Boolean) as string[]
  const canDelete = linksKnown && linked.length === 0

  async function toggleActive() {
    setFailure(null)
    try {
      const stored = await save.mutateAsync({ ...worker, active: !worker.active })
      queryClient.setQueryData(queryKeys.record(workspace.id, 'workers', worker.id), stored)
      showToast(stored.active ? 'Worker reactivated' : 'Worker inactivated')
      setSheet(null)
    } catch {
      setSheet(null)
      setFailure(`Couldn't ${worker.active ? 'inactivate' : 'reactivate'} ${name}. Nothing changed: try again.`)
    }
  }

  async function deleteWorker() {
    setFailure(null)
    try {
      await remove.mutateAsync(worker.id)
      queryClient.removeQueries({ queryKey: queryKeys.record(workspace.id, 'workers', worker.id) })
      showToast('Worker deleted')
      navigate('/app/workers', { replace: true })
    } catch {
      setSheet(null)
      setFailure(`Couldn't delete ${name}. Nothing changed: try again.`)
    }
  }

  return (
    <section aria-labelledby="manage-title" className="flex flex-col gap-3">
      <h2 id="manage-title" className="font-display text-section font-bold">
        Manage worker
      </h2>
      {!online && (
        <InlineAlert tone="warn" icon={CloudOff} title="Needs a connection">
          Editing, inactivating and deleting existing workers are checked by the server. Connect to change {name}'s profile.
        </InlineAlert>
      )}
      {failure && (
        <InlineAlert tone="err" role="alert">
          {failure}
        </InlineAlert>
      )}

      <Card className="flex flex-col gap-2">
        <p className="text-small text-muted">
          {worker.active
            ? `Inactive workers can't be picked for new plans or work. Their history is kept.`
            : `Reactivating lets you pick ${name} for new plans and work again.`}
        </p>
        <Button variant="secondary" icon={worker.active ? UserX : UserCheck} disabled={!online} onClick={() => setSheet('status')}>
          {worker.active ? 'Inactivate worker' : 'Reactivate worker'}
        </Button>
      </Card>

      <Card className="flex flex-col gap-2">
        {!linksKnown ? (
          <p className="text-small text-muted">Checking whether {name} has any records…</p>
        ) : canDelete ? (
          <p className="text-small text-muted">{name} has no plans, attendance, work or trips, so the profile can be deleted.</p>
        ) : (
          <p className="text-small text-muted">
            <span className="font-bold text-ink">Can't delete: </span>
            {name} has {linked.join(', ')}. {worker.active ? 'Inactivate the worker instead to keep that history.' : 'The profile stays inactive to keep that history.'}
          </p>
        )}
        <Button variant="danger" icon={Trash2} disabled={!online || !canDelete} onClick={() => setSheet('delete')}>
          Delete worker
        </Button>
      </Card>

      <ConfirmSheet
        open={sheet === 'status'}
        title={worker.active ? `Inactivate ${worker.fullName}?` : `Reactivate ${worker.fullName}?`}
        consequence={
          worker.active
            ? `${name}'s plans, attendance, work and trips are kept. ${name} can't be picked for new plans or work until reactivated.${
                futurePlans > 0 ? ` ${plural(futurePlans, 'future plan includes', 'future plans include')} ${name} and will be flagged for review, not changed.` : ''
              }`
            : `${name} can be picked for new plans and work again. The same profile and history are used.`
        }
        confirmLabel={worker.active ? 'Yes, inactivate worker' : 'Reactivate worker'}
        cancelLabel={worker.active ? 'Keep active' : 'Keep inactive'}
        busy={save.isPending}
        onConfirm={() => void toggleActive()}
        onCancel={() => setSheet(null)}
      />
      <ConfirmSheet
        open={sheet === 'delete'}
        title={`Delete ${worker.fullName}?`}
        consequence="The profile is removed for everyone in this business. This can't be undone."
        confirmLabel="Yes, delete worker"
        cancelLabel="Keep worker"
        destructive
        busy={remove.isPending}
        onConfirm={() => void deleteWorker()}
        onCancel={() => setSheet(null)}
      />
    </section>
  )
}
