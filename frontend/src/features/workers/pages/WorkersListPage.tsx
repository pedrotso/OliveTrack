import { useMemo } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Plus, SearchX, UserX, Users } from 'lucide-react'
import ScreenTitle from '../../../components/shell/ScreenTitle'
import ActionDock from '../../../components/shell/ActionDock'
import { Button, ButtonLink } from '../../../components/ui/Button'
import { SearchInput } from '../../../components/ui/SearchInput'
import { Card } from '../../../components/ui/Card'
import { ListRow } from '../../../components/ui/ListRow'
import { Avatar } from '../../../components/ui/Avatar'
import { SyncStamp } from '../../../components/ui/SyncStamp'
import { EmptyState } from '../../../components/ui/EmptyState'
import { ErrorState } from '../../../components/ui/ErrorState'
import { LoadingState } from '../../../components/ui/LoadingState'
import { useList } from '../../../data/hooks'
import { usePermission, useSession } from '../../../data/session'
import type { Worker } from '../../../mocks/types'
import { capabilityLabels, normalise } from '../lib/workerText'

type Filter = 'active' | 'drivers' | 'machinery' | 'inactive' | 'all'

const filters: { value: Filter; label: string; test: (w: Worker) => boolean }[] = [
  { value: 'active', label: 'Active', test: (w) => w.active },
  { value: 'drivers', label: 'Drivers', test: (w) => w.isDriver },
  { value: 'machinery', label: 'Machinery', test: (w) => w.canOperateMachinery },
  { value: 'inactive', label: 'Inactive', test: (w) => !w.active },
  { value: 'all', label: 'All', test: () => true },
]

const emptyFilterText: Record<Filter, string> = {
  active: 'No active workers',
  drivers: 'No drivers',
  machinery: 'No machinery operators',
  inactive: 'No inactive workers',
  all: 'No workers',
}

const matches = (worker: Worker, query: string) =>
  !query || [worker.fullName, worker.phone, worker.idNumber].some((value) => normalise(value).includes(query))

/** Workers tab (UC-07 step 1, FR-023): search, filter and open a profile; Add worker with permission. */
export default function WorkersListPage() {
  const { online } = useSession()
  const canManage = usePermission('workers.manage')
  const workers = useList('workers')
  const [params, setParams] = useSearchParams()
  const search = params.get('q') ?? ''
  const filter = (filters.find((f) => f.value === params.get('show'))?.value ?? 'active') as Filter

  // Kept in the address so Back from a profile returns to the same search and filter.
  const update = (key: 'q' | 'show', value: string) =>
    setParams(
      (current) => {
        const next = new URLSearchParams(current)
        if (value && !(key === 'show' && value === 'active')) next.set(key, value)
        else next.delete(key)
        return next
      },
      { replace: true },
    )

  const all = useMemo(() => [...(workers.data ?? [])].sort((a, b) => a.fullName.localeCompare(b.fullName, 'es')), [workers.data])
  const query = normalise(search)
  const test = filters.find((f) => f.value === filter)!.test
  const inFilter = all.filter(test)
  const shown = inFilter.filter((w) => matches(w, query))
  // When a search finds nothing here but somebody elsewhere, say so instead of a bare "no results".
  const elsewhere = query && shown.length === 0 ? all.filter((w) => matches(w, query)).length : 0
  const activeCount = all.filter((w) => w.active).length

  return (
    <>
      <ScreenTitle
        title="Workers"
        aside={
          workers.data && (
            <p className="pb-1 text-small text-muted">
              <span className="font-display text-body font-bold text-ink tabular">{activeCount}</span> active
              {all.length > activeCount && ` · ${all.length - activeCount} inactive`}
            </p>
          )
        }
      />

      <SearchInput
        label="Search workers by name, phone or ID number"
        placeholder="Name, phone or ID number"
        value={search}
        onChange={(value) => update('q', value)}
      />

      <div role="group" aria-label="Show" className="flex flex-wrap gap-2">
        {filters.map((f) => (
          <button
            key={f.value}
            type="button"
            aria-pressed={filter === f.value}
            onClick={() => update('show', f.value)}
            className={`inline-flex min-h-12 items-center rounded-full border-2 px-4 text-small font-bold ${
              filter === f.value ? 'border-ink bg-ink text-white' : 'border-line bg-surface text-ink hover:bg-olival-100'
            }`}
          >
            {f.label}
          </button>
        ))}
      </div>

      {workers.isPending ? (
        <LoadingState label="Loading workers…" rows={5} />
      ) : workers.isError ? (
        <ErrorState
          title="Couldn't load workers"
          action={
            <Button variant="secondary" onClick={() => workers.refetch()}>
              Try again
            </Button>
          }
        >
          {online
            ? 'The list is not available right now. Workers saved on this phone are safe.'
            : 'The worker list is not stored on this phone yet. This does not mean the workers don’t exist: connect and try again.'}
        </ErrorState>
      ) : all.length === 0 ? (
        <EmptyState
          title="No workers yet"
          icon={Users}
          action={canManage && <ButtonLink to="/app/workers/new" icon={Plus}>Add worker</ButtonLink>}
        >
          {canManage ? 'Add the people who work on your farm so you can plan and record their work.' : 'Workers added by the owner or a manager appear here.'}
        </EmptyState>
      ) : shown.length === 0 ? (
        <EmptyState
          title={query ? `Nobody matches “${search}”` : emptyFilterText[filter]}
          icon={query ? SearchX : UserX}
          action={
            elsewhere > 0 ? (
              <Button variant="secondary" onClick={() => update('show', 'all')}>
                Show all workers
              </Button>
            ) : query ? (
              <Button variant="secondary" onClick={() => update('q', '')}>
                Clear search
              </Button>
            ) : undefined
          }
        >
          {elsewhere > 0
            ? `${elsewhere} ${elsewhere === 1 ? 'worker matches' : 'workers match'} under another filter.`
            : query
              ? 'Check the spelling, or search by phone or ID number.'
              : undefined}
        </EmptyState>
      ) : (
        <>
          <p role="status" className="text-small text-muted">
            {query ? `${shown.length} of ${inFilter.length} shown` : `${shown.length} ${shown.length === 1 ? 'worker' : 'workers'}`}
          </p>
          <Card flush>
            <ul className="divide-y divide-line">
              {shown.map((worker) => (
                <li key={worker.id}>
                  <WorkerRow worker={worker} />
                </li>
              ))}
            </ul>
          </Card>
        </>
      )}

      {canManage && (
        <ActionDock>
          <ButtonLink to="/app/workers/new" size="lg" block icon={Plus}>
            Add worker
          </ButtonLink>
        </ActionDock>
      )}
    </>
  )
}

function WorkerRow({ worker }: { worker: Worker }) {
  const capabilities = capabilityLabels(worker)
  return (
    <ListRow
      to={`/app/workers/${worker.id}`}
      leading={<Avatar name={worker.fullName} />}
      title={worker.fullName}
      meta={
        (!worker.active || capabilities.length > 0) && (
          <>
            {!worker.active && <span className="font-bold text-ink">Inactive</span>}
            {!worker.active && capabilities.length > 0 && ' · '}
            {capabilities.join(' · ')}
          </>
        )
      }
      trailing={worker.sync === 'accepted' ? undefined : <SyncStamp state={worker.sync} />}
    />
  )
}
