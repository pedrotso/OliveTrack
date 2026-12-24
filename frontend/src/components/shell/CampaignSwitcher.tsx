import { useId, useRef } from 'react'
import { Link } from 'react-router-dom'
import { Check, ChevronDown, Plus, X } from 'lucide-react'
import { ButtonLink, IconButton } from '../ui/Button'
import { useList } from '../../data/hooks'
import { usePermission } from '../../data/session'
import type { Campaign, Property } from '../../mocks/types'
import { useCurrentCampaign } from './currentCampaignContext'
import { campaignStatusLabels } from '../ui/statusLabels'

/** "North grove · In progress": covered properties, then status in words (never colour alone). */
function campaignSummary(campaign: Campaign, properties: Property[] | undefined): string {
  const names = campaign.coverage
    .map((c) => properties?.find((p) => p.id === c.propertyId)?.name)
    .filter((name): name is string => Boolean(name))
  const where =
    names.length === 0 ? 'No property yet' : names.length === 1 ? names[0] : `${names[0]} + ${names.length - 1} more`
  return `${where} · ${campaignStatusLabels[campaign.status]}`
}

const titleClass = 'block font-display text-[21px] leading-[1.1] font-bold'

/** Current campaign in the app bar; opens a bottom sheet to pick another one. */
export default function CampaignSwitcher() {
  const { campaign, campaigns, setCampaignId, isLoading } = useCurrentCampaign()
  const { data: properties } = useList('properties')
  const canManage = usePermission('campaigns.manage')
  const dialogRef = useRef<HTMLDialogElement>(null)
  const headingId = useId()

  const close = () => dialogRef.current?.close()

  if (isLoading) {
    return <p className={`${titleClass} min-h-12 py-2 text-muted`}>Loading campaign…</p>
  }

  if (campaigns.length === 0) {
    return (
      <div className="min-w-0">
        <p className={titleClass}>No campaign yet</p>
        {canManage ? (
          <Link
            to="/app/campaigns/new"
            className="-ml-1 inline-flex min-h-12 items-center gap-1 rounded-control px-1 text-small font-bold text-olival-600 underline decoration-2 underline-offset-4"
          >
            <Plus aria-hidden="true" className="size-[18px]" />
            Create a campaign
          </Link>
        ) : (
          <p className="text-caption text-muted">Ask the owner to create one.</p>
        )}
      </div>
    )
  }

  return (
    <>
      <button
        type="button"
        aria-haspopup="dialog"
        onClick={() => dialogRef.current?.showModal()}
        className="-ml-1 inline-flex min-h-12 min-w-0 items-center gap-1.5 rounded-control px-1 text-left text-ink hover:bg-olival-100"
      >
        <span className="min-w-0">
          <span className="sr-only">Current campaign: </span>
          <span className={`${titleClass} break-words`}>{campaign ? campaign.name : 'Choose a campaign'}</span>
          <span className="block text-caption text-muted">
            {campaign ? campaignSummary(campaign, properties) : 'No campaign selected'}
          </span>
        </span>
        <ChevronDown aria-hidden="true" className="size-5 shrink-0" />
      </button>

      <dialog
        ref={dialogRef}
        aria-labelledby={headingId}
        // A click on the dialog element itself is a click on the backdrop.
        onClick={(event) => event.target === event.currentTarget && close()}
        className="mx-auto mt-auto mb-0 max-h-[85dvh] w-full max-w-lg rounded-t-sheet border-0 bg-surface p-0 text-ink backdrop:bg-ink/45"
      >
        <div className="flex flex-col gap-3 px-4 pt-2.5 pb-[calc(18px+env(safe-area-inset-bottom))]">
          <span aria-hidden="true" className="mx-auto h-[5px] w-10 rounded-full bg-line" />
          <div className="flex items-center justify-between gap-2">
            <h2 id={headingId} className="font-display text-section font-bold">
              Choose campaign
            </h2>
            <IconButton icon={X} label="Close" onClick={close} className="-mr-2" />
          </div>
          <ul className="flex flex-col gap-2">
            {campaigns.map((c) => {
              const selected = c.id === campaign?.id
              return (
                <li key={c.id}>
                  <button
                    type="button"
                    aria-current={selected ? 'true' : undefined}
                    onClick={() => {
                      setCampaignId(c.id)
                      close()
                    }}
                    className={`flex min-h-14 w-full items-center justify-between gap-3 rounded-control border-2 px-3 py-2 text-left ${
                      selected ? 'border-olival-600 bg-olival-100' : 'border-line bg-surface hover:bg-pedra'
                    }`}
                  >
                    <span className="min-w-0">
                      <span className="block font-bold break-words">{c.name}</span>
                      <span className="block text-small text-muted">{campaignSummary(c, properties)}</span>
                    </span>
                    {selected && (
                      <span className="inline-flex shrink-0 items-center gap-1 text-small font-bold text-olival-700">
                        <Check aria-hidden="true" className="size-5" />
                        Current
                      </span>
                    )}
                  </button>
                </li>
              )
            })}
          </ul>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <ButtonLink to="/app/campaigns" variant="tertiary" onClick={close}>
              All campaigns
            </ButtonLink>
            {canManage && (
              <ButtonLink to="/app/campaigns/new" variant="secondary" icon={Plus} onClick={close}>
                New campaign
              </ButtonLink>
            )}
          </div>
        </div>
      </dialog>
    </>
  )
}
