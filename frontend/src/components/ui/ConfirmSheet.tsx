import type { ReactNode } from 'react'
import { BottomSheet } from './BottomSheet'
import { Button } from './Button'

interface ConfirmSheetProps {
  open: boolean
  /** A question naming the thing: "Cancel trip 3?" */
  title: string
  /** What happens next, in plain words, including whether it can be undone. */
  consequence: ReactNode
  /** Active verb: "Yes, cancel trip". */
  confirmLabel: string
  /** Names what is kept: "Keep trip". */
  cancelLabel: string
  /** Red confirm button and focus on the safe choice first. */
  destructive?: boolean
  onConfirm: () => void
  onCancel: () => void
  /** While the action runs: spinner on confirm, the sheet cannot be dismissed. */
  busy?: boolean
}

/** Confirmation for destructive or consequential actions, with the consequence written out. */
export function ConfirmSheet({
  open,
  title,
  consequence,
  confirmLabel,
  cancelLabel,
  destructive = false,
  onConfirm,
  onCancel,
  busy = false,
}: ConfirmSheetProps) {
  return (
    <BottomSheet open={open} onClose={busy ? () => {} : onCancel} title={title} description={consequence}>
      <div className="flex flex-col gap-2.5">
        <Button variant={destructive ? 'danger-solid' : 'primary'} block loading={busy} onClick={onConfirm}>
          {confirmLabel}
        </Button>
        <Button variant="tertiary" block disabled={busy} onClick={onCancel} data-autofocus={destructive || undefined}>
          {cancelLabel}
        </Button>
      </div>
    </BottomSheet>
  )
}
