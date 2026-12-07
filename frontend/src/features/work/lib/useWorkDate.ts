import { useSearchParams } from 'react-router-dom'
import { useSession } from '../../../data/session'
import type { ISODate } from '../../../mocks/types'
import { businessToday, isIsoDate } from './time'

/**
 * Working date from `?date=` (retrospective entry, FR-035), defaulting to today's business date.
 * A date after today is reported as `future` so the screen can explain it instead of recording it.
 */
export function useWorkDate() {
  const { workspace } = useSession()
  const [params, setParams] = useSearchParams()
  const today = businessToday(workspace.timezone)
  const raw = params.get('date')
  const date: ISODate = isIsoDate(raw) ? raw : today
  const setDate = (next: string) => {
    if (!isIsoDate(next)) return
    setParams((current) => {
      const copy = new URLSearchParams(current)
      if (next === today) copy.delete('date')
      else copy.set('date', next)
      return copy
    }, { replace: true })
  }
  return { date, today, isToday: date === today, future: date > today, setDate, query: date === today ? '' : `?date=${date}` }
}
