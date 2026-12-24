import { useState } from 'react'
import { Avatar } from '../../../components/ui/Avatar'
import { BottomSheet } from '../../../components/ui/BottomSheet'
import { Button } from '../../../components/ui/Button'
import { ListRow } from '../../../components/ui/ListRow'
import { SearchInput } from '../../../components/ui/SearchInput'
import { SyncStamp } from '../../../components/ui/SyncStamp'
import type { Worker } from '../../../mocks/types'
import { formatDate } from '../../../lib/format'
import { matchesName } from '../lib/describe'

interface AddWorkerSheetProps {
  open: boolean
  onClose: () => void
  /** Active workers not yet expected on the date. */
  workers: Worker[]
  date: string
  onPick: (worker: Worker) => void
}

/** Pick an unplanned worker who came to work (UC-10 A2). Workers created offline are included. */
export function AddWorkerSheet({ open, onClose, workers, date, onPick }: AddWorkerSheetProps) {
  const [query, setQuery] = useState('')
  const found = workers.filter((w) => matchesName(w.fullName, query))
  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title="Add a worker"
      description={`Not planned for ${formatDate(date)}. The worker you pick is marked present.`}
    >
      <div className="flex flex-col gap-3">
        <SearchInput label="Search workers" value={query} onChange={setQuery} placeholder="Name" />
        {found.length === 0 ? (
          <p className="text-small text-muted">
            {workers.length === 0 ? 'Every active worker is already on the list.' : 'No worker matches. Inactive workers are not listed.'}
          </p>
        ) : (
          <ul className="divide-y divide-line overflow-hidden rounded-card border border-line">
            {found.map((w) => (
              <li key={w.id}>
                <ListRow
                  leading={<Avatar name={w.fullName} />}
                  title={w.fullName}
                  meta={w.sync === 'accepted' ? undefined : <SyncStamp state={w.sync} className="mt-1" />}
                  trailing={<span className="text-small font-bold text-olival-600">Mark present</span>}
                  onClick={() => {
                    onPick(w)
                    setQuery('')
                  }}
                />
              </li>
            ))}
          </ul>
        )}
        <Button variant="tertiary" block onClick={onClose}>
          Close
        </Button>
      </div>
    </BottomSheet>
  )
}
