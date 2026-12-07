import { Check, Info, X } from 'lucide-react'
import type { AttendanceStatus } from '../../../mocks/types'
import { Avatar } from '../../../components/ui/Avatar'
import { Segmented, type SegmentedOption } from '../../../components/ui/Segmented'
import { AttendanceTag } from '../../../components/ui/StatusTag'
import { SyncStamp } from '../../../components/ui/SyncStamp'
import { syncRecordBorder } from '../../../components/ui/syncStyles'
import type { Decision, ChangeRule } from '../lib/useAttendanceDecisions'
import type { DayWorker } from '../lib/useWorkDay'

const options: SegmentedOption<Decision>[] = [
  { value: 'present', label: 'Present', icon: Check },
  { value: 'absent', label: 'Absent', icon: X, tone: 'ink' },
]

interface AttendanceRowProps {
  row: DayWorker
  status: AttendanceStatus
  /** Plan or work line, e.g. "Planned · El Pozo · 08:00–16:30". */
  meta: string
  rule: ChangeRule
  onDecide: (status: Decision) => void
}

/** One expected worker with a Present/Absent choice that saves on tap (UC-10 step 4). */
export function AttendanceRow({ row, status, meta, rule, onDecide }: AttendanceRowProps) {
  const { worker, attendance } = row
  // Before the first decision there is nothing synchronised to show; afterwards the stamp is the record's.
  const sync = attendance && attendance.status !== 'awaiting' && attendance.status === status ? attendance.sync : null
  return (
    <li className={`flex flex-col gap-2.5 rounded-card border bg-surface px-3 py-2.5 ${sync ? `border-2 ${syncRecordBorder[sync]}` : 'border-line'}`}>
      <div className="flex min-w-0 items-center gap-3">
        <Avatar name={worker.fullName} />
        <div className="min-w-0 flex-1">
          <p className="font-bold leading-tight break-words">{worker.fullName}</p>
          <p className="text-caption text-muted break-words">{meta}</p>
        </div>
      </div>
      {rule.allowed ? (
        <Segmented options={options} value={status === 'awaiting' ? null : status} onChange={onDecide} label={`${worker.fullName} attendance`} />
      ) : (
        <div className="flex flex-col gap-1.5">
          <AttendanceTag status={status} className="self-start" />
          {rule.reason && (
            <p className="flex items-start gap-1.5 text-caption text-muted">
              <Info aria-hidden="true" className="mt-px size-4 shrink-0" />
              {rule.reason}
            </p>
          )}
        </div>
      )}
      {sync && <SyncStamp state={sync} className="self-start" />}
    </li>
  )
}
