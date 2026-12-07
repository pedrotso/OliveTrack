import { useState } from 'react'
import type { ISODate, WorkPeriod, WorkPlan } from '../../../mocks/types'
import { formatDate } from '../../../lib/format'
import { BottomSheet } from '../../../components/ui/BottomSheet'
import { Button } from '../../../components/ui/Button'
import { DateInput } from '../../../components/ui/DateInput'
import { Field } from '../../../components/ui/Field'
import { ListRow } from '../../../components/ui/ListRow'
import { SyncStamp } from '../../../components/ui/SyncStamp'
import { addDays, weekdayName } from '../lib/dates'
import { countAreas, countWorkers, plural } from '../lib/planning'

const REPLACES = 'It replaces the areas, workers and hours entered below. The source stays unchanged.'

/** Pick an existing plan of the campaign to copy (UC-08 A5). */
export function CopyPlanSheet({ open, plans, onPick, onClose }: { open: boolean; plans: WorkPlan[]; onPick: (plan: WorkPlan) => void; onClose: () => void }) {
  const sorted = [...plans].sort((a, b) => b.date.localeCompare(a.date))
  return (
    <BottomSheet open={open} onClose={onClose} title="Copy a plan" description={REPLACES}>
      {sorted.length === 0 ? (
        <p className="text-small text-muted">This campaign has no plans to copy yet.</p>
      ) : (
        <ul className="-mx-4 divide-y divide-line border-y border-line">
          {sorted.map((plan) => (
            <li key={plan.id}>
              <ListRow
                onClick={() => onPick(plan)}
                title={`${weekdayName(plan.date, 'short')} ${formatDate(plan.date)}`}
                meta={`${plural(countWorkers(plan.assignments), 'worker')} · ${plural(countAreas(plan.assignments), 'area')}`}
                trailing={plan.sync !== 'accepted' ? <SyncStamp state={plan.sync} /> : undefined}
              />
            </li>
          ))}
        </ul>
      )}
      <Button variant="tertiary" block className="mt-3" onClick={onClose}>
        Keep my entries
      </Button>
    </BottomSheet>
  )
}

interface ActualWorkSheetProps {
  open: boolean
  today: ISODate
  /** Recorded work periods of the current campaign. */
  periods: WorkPeriod[]
  onPick: (date: ISODate, periods: WorkPeriod[]) => void
  onClose: () => void
}

/** Use the actual work of a past day as a planning proposal (UC-08 A6). */
export function ActualWorkSheet({ open, today, periods, onPick, onClose }: ActualWorkSheetProps) {
  const [date, setDate] = useState(addDays(today, -1))
  const ofDay = periods.filter((p) => p.date === date)
  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title="Use actual work as a basis"
      description={`Workers, areas, hours and tasks recorded that day become a proposal. Attendance and confirmed hours are not copied. ${REPLACES}`}
    >
      <div className="flex flex-col gap-3">
        <Field label="Day worked">
          <DateInput value={date} max={today} onChange={setDate} />
        </Field>
        <p role="status" className="text-small">
          {!date
            ? 'Choose a day.'
            : ofDay.length
              ? `${plural(countWorkers(ofDay), 'worker')} recorded in ${plural(countAreas(ofDay), 'area')} on ${formatDate(date)}.`
              : `No actual work recorded on ${formatDate(date)}.`}
        </p>
        <Button block disabled={ofDay.length === 0} onClick={() => onPick(date, ofDay)}>
          Use this day
        </Button>
        <Button variant="tertiary" block onClick={onClose}>
          Keep my entries
        </Button>
      </div>
    </BottomSheet>
  )
}
