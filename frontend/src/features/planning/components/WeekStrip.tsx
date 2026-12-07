import { ChevronLeft, ChevronRight } from 'lucide-react'
import type { ISODate } from '../../../mocks/types'
import { formatDate } from '../../../lib/format'
import { Button, IconButton } from '../../../components/ui/Button'
import { addDays, startOfWeek, weekDates, weekdayName } from '../lib/dates'

interface WeekStripProps {
  selected: ISODate
  today: ISODate
  /** Dates that have a plan: marked with a dot and named in the button's label. */
  planned: Set<ISODate>
  onSelect: (date: ISODate) => void
}

/** Monday-first week with previous/next week, today marked and the selected day outlined. */
export function WeekStrip({ selected, today, planned, onSelect }: WeekStripProps) {
  const monday = startOfWeek(selected)
  const thisWeek = monday === startOfWeek(today)
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-center gap-1">
        <IconButton icon={ChevronLeft} label="Previous week" onClick={() => onSelect(addDays(selected, -7))} />
        <p className="min-w-0 flex-1 text-center text-small font-bold">
          Week of <span className="font-display tabular">{formatDate(monday)}</span>
        </p>
        {!thisWeek && (
          <Button variant="tertiary" size="sm" onClick={() => onSelect(today)}>
            Today
          </Button>
        )}
        <IconButton icon={ChevronRight} label="Next week" onClick={() => onSelect(addDays(selected, 7))} />
      </div>
      <div className="@container">
        {/* Seven columns on a phone; four rows of buttons at 200 % zoom so nothing is cut off. */}
        <div role="group" aria-label={`Week of ${formatDate(monday)}`} className="grid grid-cols-4 gap-0.5 @[19rem]:grid-cols-7">
          {weekDates(selected).map((date) => {
            const isSelected = date === selected
            const isToday = date === today
            const hasPlan = planned.has(date)
            const label = `${isToday ? 'Today, ' : ''}${weekdayName(date)} ${formatDate(date)}, ${hasPlan ? 'has a plan' : 'no plan'}`
            return (
              <button
                key={date}
                type="button"
                aria-label={label}
                aria-current={isSelected ? 'date' : undefined}
                onClick={() => onSelect(date)}
                className={`flex min-h-14 flex-col items-center justify-center rounded-[10px] border-2 py-1 text-caption ${
                  isSelected ? 'border-olival-600 bg-surface' : 'border-transparent hover:bg-olival-100'
                } ${isToday ? 'font-bold text-olival-700' : 'text-muted'}`}
              >
                <span aria-hidden="true">{isToday ? 'Today' : weekdayName(date, 'short')}</span>
                <b
                  aria-hidden="true"
                  className={`font-display text-[18px] leading-tight text-ink tabular ${isToday ? 'rounded-full bg-olival-100 px-1.5' : ''}`}
                >
                  {date.slice(8)}
                </b>
                <span aria-hidden="true" className={`mt-0.5 size-1.5 rounded-full ${hasPlan ? 'bg-olival-600' : 'bg-transparent'}`} />
              </button>
            )
          })}
        </div>
      </div>
    </div>
  )
}
