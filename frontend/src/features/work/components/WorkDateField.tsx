import { DateInput } from '../../../components/ui/DateInput'
import { Field } from '../../../components/ui/Field'
import { formatWeekdayDate } from '../lib/time'

interface WorkDateFieldProps {
  date: string
  today: string
  onChange: (date: string) => void
  future?: boolean
}

/** Working date picker: any date up to today, for retrospective entry (UC-10 A10, FR-035). */
export function WorkDateField({ date, today, onChange, future = false }: WorkDateFieldProps) {
  return (
    <Field
      label="Working date"
      hint={date === today ? 'Today' : formatWeekdayDate(date)}
      error={future ? `Work can't be recorded for a future date. Choose a date up to today.` : null}
    >
      <DateInput value={date} max={today} onChange={onChange} />
    </Field>
  )
}
