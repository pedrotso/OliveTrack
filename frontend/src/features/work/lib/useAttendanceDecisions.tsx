// Saving attendance decisions from Today, the attendance list and the actual-work entry. Each tap saves
// immediately (on the phone first when offline). Present → absent with work recorded removes that work
// only after confirmation (UC-11 A2).
import { useRef, useState } from 'react'
import { Smartphone } from 'lucide-react'
import { useRemoveRecord, useSaveRecord } from '../../../data/hooks'
import { usePermission, useSession } from '../../../data/session'
import type { Attendance, AttendanceStatus, Campaign, ID, ISODate } from '../../../mocks/types'
import { ConfirmSheet } from '../../../components/ui/ConfirmSheet'
import { useToast } from '../../../components/ui/toastContext'
import { newId } from '../../../lib/ids'
import { formatDate } from '../../../lib/format'
import type { DayWorker } from './useWorkDay'
import { formatRange } from './time'

export type Decision = Exclude<AttendanceStatus, 'awaiting'>

export interface ChangeRule {
  allowed: boolean
  /** Why the decision cannot be changed here, shown next to the worker. */
  reason?: string
}

export function useAttendanceDecisions(date: ISODate, campaigns: Map<ID, Campaign>) {
  const { workspace } = useSession()
  const canRecord = usePermission('work.record')
  const canCorrect = usePermission('work.correct')
  const save = useSaveRecord('attendance')
  const removePeriod = useRemoveRecord('workPeriods')
  const { showToast, dismissToast } = useToast()
  const lastToast = useRef<number | null>(null)
  // Decisions made on this screen during this visit: shown at once and still changeable (a mis-tap).
  const [overlay, setOverlay] = useState<{ date: ISODate; map: Record<ID, Decision> }>({ date, map: {} })
  const decidedHere = overlay.date === date ? overlay.map : {}
  const [absenceFor, setAbsenceFor] = useState<DayWorker | null>(null)
  const [busy, setBusy] = useState(false)

  const statusOf = (row: DayWorker): AttendanceStatus => decidedHere[row.worker.id] ?? row.status

  function ruleFor(row: DayWorker): ChangeRule {
    // The screen says once that the user can't record; no reason repeated on every row.
    if (!canRecord) return { allowed: false }
    const closed = row.periods.some((p) => campaigns.get(p.campaignId)?.status === 'closed')
    if (row.periods.length > 0 && !canCorrect) return { allowed: false, reason: 'Work is already recorded for this worker. Changing attendance needs permission to correct work.' }
    if (row.periods.length > 0 && closed) return { allowed: false, reason: 'Work is recorded on a closed campaign. The campaign must be reopened before attendance can change.' }
    const decided = statusOf(row) !== 'awaiting' && !(row.worker.id in decidedHere)
    if (decided && !canCorrect) return { allowed: false, reason: 'Changing a saved decision needs permission to correct work.' }
    return { allowed: true }
  }

  function toast(message: string, local: boolean) {
    if (lastToast.current !== null) dismissToast(lastToast.current)
    lastToast.current = local
      ? showToast(`${message} on this phone. It will be sent when you're back online.`, { icon: Smartphone })
      : showToast(`${message}.`)
  }

  function remember(workerId: ID, status: Decision | null) {
    setOverlay((current) => {
      const map = { ...(current.date === date ? current.map : {}) }
      if (status) map[workerId] = status
      else delete map[workerId]
      return { date, map }
    })
  }

  function recordFor(row: DayWorker, status: Decision): Attendance {
    if (row.attendance) return { ...row.attendance, status }
    return {
      id: newId(),
      workspaceId: workspace.id,
      revision: 0,
      sync: 'local',
      updatedAt: new Date().toISOString(),
      workerId: row.worker.id,
      date,
      status,
    }
  }

  /** Saves one decision; returns whether it was stored only on the phone, or null on failure. */
  async function persist(row: DayWorker, status: Decision): Promise<boolean | null> {
    const previous = decidedHere[row.worker.id] ?? null
    remember(row.worker.id, status)
    try {
      const saved = await save.mutateAsync(recordFor(row, status))
      return saved.sync === 'local'
    } catch {
      remember(row.worker.id, previous)
      return null
    }
  }

  function failed(name: string) {
    if (lastToast.current !== null) dismissToast(lastToast.current)
    lastToast.current = showToast(`Couldn't save attendance for ${name}. Try again.`, { duration: 8000 })
  }

  /** Present or absent for one worker. Absence over recorded work asks first. */
  async function decide(row: DayWorker, status: Decision) {
    if (statusOf(row) === status || !ruleFor(row).allowed) return
    if (status === 'absent' && row.periods.length > 0) {
      setAbsenceFor(row)
      return
    }
    const local = await persist(row, status)
    if (local === null) failed(row.worker.fullName)
    else toast(`${row.worker.fullName}: ${status === 'present' ? 'present' : 'absent'}. Saved`, local)
  }

  /** "All present" for every worker still to confirm. */
  async function markAllPresent(rows: DayWorker[]) {
    setBusy(true)
    let local = false
    let saved = 0
    for (const row of rows) {
      const result = await persist(row, 'present')
      if (result === null) continue
      saved += 1
      local ||= result
    }
    setBusy(false)
    if (saved < rows.length) failed(`${rows.length - saved} workers`)
    else toast(`${saved} workers marked present. Saved`, local)
  }

  async function confirmAbsence() {
    const row = absenceFor
    if (!row) return
    setBusy(true)
    try {
      for (const p of row.periods) await removePeriod.mutateAsync(p.id)
    } catch {
      setBusy(false)
      setAbsenceFor(null)
      failed(row.worker.fullName)
      return
    }
    const local = await persist(row, 'absent')
    setBusy(false)
    setAbsenceFor(null)
    if (local === null) failed(row.worker.fullName)
    else toast(`${row.worker.fullName} marked absent and ${row.periods.length === 1 ? '1 work period' : `${row.periods.length} work periods`} removed. Saved`, local)
  }

  const count = absenceFor?.periods.length ?? 0
  const breaks = absenceFor?.periods.reduce((n, p) => n + p.breaks.length, 0) ?? 0
  const sheet = (
    <ConfirmSheet
      open={absenceFor !== null}
      title={`Mark ${absenceFor?.worker.fullName ?? 'worker'} absent?`}
      consequence={
        <>
          {count === 1 ? '1 work period' : `${count} work periods`}
          {breaks > 0 ? ` and ${breaks === 1 ? '1 break' : `${breaks} breaks`}` : ''} recorded on {formatDate(date)} will be removed (
          {absenceFor?.periods.map((p) => formatRange(p.start, p.end, workspace.timezone)).join(', ')}). Worked hours for the day go down. The plan is not changed. You
          can't undo this here.
        </>
      }
      confirmLabel="Yes, remove work and mark absent"
      cancelLabel="Keep worker present"
      destructive
      busy={busy}
      onConfirm={() => void confirmAbsence()}
      onCancel={() => setAbsenceFor(null)}
    />
  )

  return { statusOf, ruleFor, decide, markAllPresent, decidedHere, busy, sheet, canRecord, canCorrect }
}
