import { useNavigate } from 'react-router-dom'
import { BottomSheet } from '../../../components/ui/BottomSheet'
import { Avatar } from '../../../components/ui/Avatar'
import { Button } from '../../../components/ui/Button'
import { SyncStamp } from '../../../components/ui/SyncStamp'
import { documentTypeLabels } from '../lib/workerText'
import { duplicateReasonLabels, type PossibleDuplicate } from '../lib/duplicates'

interface DuplicatesSheetProps {
  open: boolean
  matches: PossibleDuplicate[]
  /** "Create anyway" for a new worker, "Save anyway" for an edit. */
  proceedLabel: string
  busy?: boolean
  onProceed: () => void
  onClose: () => void
}

/**
 * Possible same-business matches before saving (UC-07 steps 3–4). Opening an existing profile ends the
 * creation; the user may also confirm a distinct worker. Nothing is merged automatically.
 */
export function DuplicatesSheet({ open, matches, proceedLabel, busy = false, onProceed, onClose }: DuplicatesSheetProps) {
  const navigate = useNavigate()
  const count = matches.length
  return (
    <BottomSheet
      open={open}
      onClose={busy ? () => {} : onClose}
      title={count === 1 ? 'This worker may already exist' : `${count} workers look similar`}
      description="Open the existing profile if it's the same person. If it's someone else, save them as a new worker. Nothing is merged."
    >
      <ul className="flex flex-col gap-2.5">
        {matches.map(({ worker, reasons }) => (
          <li key={worker.id} className="flex flex-col gap-2.5 rounded-card border border-line bg-pedra p-3">
            <div className="flex items-start gap-3">
              <Avatar name={worker.fullName} />
              <div className="min-w-0 flex-1">
                <p className="font-bold leading-tight break-words">{worker.fullName}</p>
                <p className="text-caption text-muted break-words">
                  {[
                    worker.idDocumentType && worker.idNumber ? `${documentTypeLabels[worker.idDocumentType]} ${worker.idNumber}` : 'No document recorded',
                    worker.phone,
                    worker.active ? null : 'Inactive',
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </p>
                <p className="mt-1 text-small font-bold text-warn">{reasons.map((r) => duplicateReasonLabels[r]).join(' · ')}</p>
              </div>
            </div>
            {worker.sync !== 'accepted' && <SyncStamp state={worker.sync} className="self-start" />}
            <Button variant="secondary" block disabled={busy} onClick={() => navigate(`/app/workers/${worker.id}`)}>
              Use this worker
            </Button>
          </li>
        ))}
      </ul>
      <div className="mt-4 flex flex-col gap-2.5">
        <Button variant="secondary" block loading={busy} onClick={onProceed}>
          {proceedLabel}
        </Button>
        <Button variant="tertiary" block disabled={busy} onClick={onClose} data-autofocus>
          Keep editing
        </Button>
      </div>
    </BottomSheet>
  )
}
