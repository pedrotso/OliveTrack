// Development-only toolbar (A4): switch between the mock users, simulate offline, send the
// pending records and reset the data. A 40 px tab on the right edge, vertically centred, so it never
// covers the top app bar, the bottom navigation or the action dock. Rendered only with VITE_DEV_SESSION.
import { useEffect, useId, useRef, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { RotateCcw, Send, X } from 'lucide-react'
import { Button, IconButton } from '../components/ui/Button'
import { useSession } from '../data/session'
import { resetMockData, sendPendingMock, setMockOnline } from './control'
import { propertyNames } from './fixtures/properties'
import { workspaces } from './fixtures/users'
import type { Permission, User } from './types'

const permissionLabels: Record<Permission, string> = {
  'properties.manage': 'properties',
  'campaigns.manage': 'campaigns',
  'workers.manage': 'workers',
  'plans.edit': 'plans',
  'work.record': 'record work',
  'work.correct': 'correct work',
  'deliveries.record': 'record deliveries',
  'deliveries.correct': 'correct deliveries',
  'weighing.record': 'tickets and analyses',
  'financial.view': 'view values',
  'financial.edit': 'edit values',
}

const roleLabel = (user: User) => (user.role === 'owner' ? 'Owner' : 'Manager')
const workspaceName = (id: string) => workspaces.find((w) => w.id === id)?.name ?? id

function permissionSummary(user: User): string {
  if (user.role === 'owner') return 'All permissions'
  if (user.permissions.length === 0) return 'View only'
  return user.permissions.map((p) => permissionLabels[p]).join(', ')
}

function scopeSummary(user: User): string {
  if (user.propertyScope === 'all') return 'All properties'
  return user.propertyScope.map((id) => propertyNames[id] ?? id).join(', ')
}

export default function DevToolbar() {
  const { user, users, online, simulateOffline, setSimulateOffline, setUserId } = useSession()
  const queryClient = useQueryClient()
  const dialogRef = useRef<HTMLDialogElement>(null)
  const [status, setStatus] = useState('')
  const [sending, setSending] = useState(false)
  const ids = { title: useId(), user: useId(), offline: useId() }

  // The mock store follows the session: offline when simulated or when the browser is offline.
  useEffect(() => {
    setMockOnline(online)
  }, [online])

  const close = () => dialogRef.current?.close()

  function switchUser(id: string) {
    // Nothing cached for one user or workspace may be shown to the next.
    queryClient.clear()
    setUserId(id)
    setStatus(`Signed in as ${users.find((u) => u.id === id)?.name ?? id}. Cache cleared.`)
  }

  async function sendPending() {
    setSending(true)
    setStatus('Sending…')
    const done = sendPendingMock()
    await queryClient.invalidateQueries() // show 'Sending' straight away
    const count = await done
    await queryClient.invalidateQueries()
    setSending(false)
    setStatus(count > 0 ? `${count} records accepted.` : 'Nothing was sent.')
  }

  async function reset() {
    resetMockData()
    queryClient.clear()
    // Refetch whatever is on screen now that the cache is empty.
    await queryClient.resetQueries()
    setStatus('Data reset to the original fixtures.')
  }

  const byWorkspace = workspaces.map((w) => ({ workspace: w, members: users.filter((u) => u.workspaceId === w.id) }))

  return (
    <>
      <button
        type="button"
        aria-haspopup="dialog"
        aria-label="Developer tools"
        title="Developer tools"
        onClick={() => dialogRef.current?.showModal()}
        className="fixed top-1/2 right-0 z-40 flex size-10 -translate-y-1/2 items-center justify-center rounded-l-control border-2 border-r-0 border-azeitona-600 bg-azeitona-100 font-display text-caption font-bold text-azeitona-600 shadow-md hover:bg-surface"
      >
        Dev
      </button>

      <dialog
        ref={dialogRef}
        aria-labelledby={ids.title}
        onClick={(e) => e.target === e.currentTarget && close()}
        className="m-auto w-[min(92vw,420px)] rounded-sheet border-2 border-line bg-surface p-0 text-ink shadow-xl backdrop:bg-ink/50"
      >
        <div className="flex flex-col gap-5 p-5">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 id={ids.title} className="font-display text-section font-bold">Developer tools</h2>
              <p className="text-small text-muted">Synthetic data only. Not in production builds.</p>
            </div>
            <IconButton icon={X} label="Close developer tools" onClick={close} />
          </div>

          <div className="flex flex-col gap-2">
            <label htmlFor={ids.user} className="text-small font-bold">Signed-in user</label>
            <select
              id={ids.user}
              value={user.id}
              onChange={(e) => switchUser(e.target.value)}
              className="min-h-12 w-full rounded-control border-2 border-field bg-surface px-3 text-body"
            >
              {byWorkspace.map(({ workspace, members }) => (
                <optgroup key={workspace.id} label={workspace.name}>
                  {members.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.name} · {roleLabel(u)}
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
            <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 rounded-control bg-pedra p-3 text-small">
              <dt className="font-bold">Workspace</dt>
              <dd>{workspaceName(user.workspaceId)}</dd>
              <dt className="font-bold">Role</dt>
              <dd>{roleLabel(user)}</dd>
              <dt className="font-bold">Can</dt>
              <dd>{permissionSummary(user)}</dd>
              <dt className="font-bold">Properties</dt>
              <dd>{scopeSummary(user)}</dd>
            </dl>
          </div>

          <div className="flex items-center justify-between gap-3">
            <label htmlFor={ids.offline} className="flex flex-col">
              <span className="font-bold">Simulate offline</span>
              <span className="text-small text-muted">Network now: {online ? 'online' : 'offline'}</span>
            </label>
            <input
              id={ids.offline}
              type="checkbox"
              role="switch"
              checked={simulateOffline}
              onChange={(e) => setSimulateOffline(e.target.checked)}
              className="size-7 shrink-0 accent-olival-600"
            />
          </div>

          <div className="flex flex-col gap-3">
            <Button variant="secondary" block icon={Send} loading={sending} disabled={!online} onClick={sendPending}>
              Send pending
            </Button>
            <Button variant="danger" block icon={RotateCcw} onClick={reset}>
              Reset data
            </Button>
          </div>
          {!online && (
            <p className="text-small text-muted">
              Go online to send the records saved on this phone.
            </p>
          )}
          <p role="status" className="min-h-[22px] text-small">{status}</p>
        </div>
      </dialog>
    </>
  )
}
