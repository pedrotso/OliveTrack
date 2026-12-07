import { useState, type ReactNode } from 'react'
import { Calendar, CloudOff, MapPin, RefreshCw, Smartphone, Users } from 'lucide-react'
import { Avatar } from '../Avatar'
import { BottomSheet } from '../BottomSheet'
import { Button } from '../Button'
import { Card } from '../Card'
import { ConfirmSheet } from '../ConfirmSheet'
import { EmptyState } from '../EmptyState'
import { ErrorState } from '../ErrorState'
import { InlineAlert } from '../InlineAlert'
import { KeyValueList } from '../KeyValueList'
import { ListRow } from '../ListRow'
import { LoadingState } from '../LoadingState'
import { RecordCard } from '../RecordCard'
import { Skeleton } from '../Skeleton'
import { Stat } from '../Stat'
import { AttendanceTag, CampaignStatusTag, DeliveryStatusTag, ValueClassificationTag } from '../StatusTag'
import { SyncStamp } from '../SyncStamp'
import { ToastProvider } from '../Toast'
import { useToast } from '../toastContext'

function Demo({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-3">
      <h3 className="font-display text-[20px] leading-tight font-semibold">{title}</h3>
      {children}
    </div>
  )
}

const campaigns = ['Harvest 2026 · North grove', 'Harvest 2026 · Los Llanos', 'Harvest 2025 · North grove']

function SheetsAndToasts() {
  const { showToast } = useToast()
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [pickerOpen, setPickerOpen] = useState(false)
  const [campaign, setCampaign] = useState(campaigns[0])

  function cancelTrip() {
    setBusy(true)
    window.setTimeout(() => {
      setBusy(false)
      setConfirmOpen(false)
      showToast('Trip 3 cancelled. It no longer counts towards campaign totals.')
    }, 1200)
  }

  return (
    <>
      <Demo title="Bottom sheet and confirmation">
        <div className="flex flex-wrap gap-2.5">
          <Button variant="danger" onClick={() => setConfirmOpen(true)}>
            Cancel trip 3
          </Button>
          <Button variant="secondary" onClick={() => setPickerOpen(true)}>
            Change campaign
          </Button>
        </div>
        <p className="text-small text-muted">Current campaign: {campaign}</p>
        <ConfirmSheet
          open={confirmOpen}
          title="Cancel trip 3?"
          consequence="The trip stays in the list as cancelled and stops counting towards campaign totals. You can't undo this here."
          confirmLabel="Yes, cancel trip"
          cancelLabel="Keep trip"
          destructive
          busy={busy}
          onConfirm={cancelTrip}
          onCancel={() => setConfirmOpen(false)}
        />
        <BottomSheet open={pickerOpen} onClose={() => setPickerOpen(false)} title="Choose campaign" description="Today, deliveries and plans follow this campaign.">
          <ul className="-mx-4 divide-y divide-line border-y border-line">
            {campaigns.map((name) => (
              <li key={name}>
                <ListRow
                  title={name}
                  meta={name === campaigns[2] ? 'Closed' : 'In progress'}
                  trailing={name === campaign ? <span className="text-caption font-bold text-olival-700">Current</span> : undefined}
                  onClick={() => {
                    setCampaign(name)
                    setPickerOpen(false)
                  }}
                />
              </li>
            ))}
          </ul>
        </BottomSheet>
      </Demo>

      <Demo title="Toast">
        <div className="flex flex-wrap gap-2.5">
          <Button
            variant="secondary"
            icon={Smartphone}
            onClick={() =>
              showToast("Attendance saved on this phone. It will be sent when you're back online.", { icon: Smartphone })
            }
          >
            Save offline
          </Button>
          <Button variant="secondary" onClick={() => showToast('Trip 2 accepted.')}>
            Show accepted
          </Button>
        </div>
        <div className="flex max-w-[420px] items-center gap-2.5 rounded-control bg-ink px-3.5 py-3 text-small text-white" aria-hidden="true">
          <Smartphone className="size-5 shrink-0 text-azeite-500" />
          <p>Static preview: attendance saved on this phone.</p>
        </div>
      </Demo>
    </>
  )
}

export default function FeedbackCatalog() {
  return (
    <ToastProvider>
      <section aria-labelledby="catalog-feedback" className="flex flex-col gap-8">
        <h2 id="catalog-feedback" className="font-display text-section font-bold">
          Feedback and records
        </h2>

        <Demo title="Status tags">
          <div className="flex flex-wrap gap-2">
            <CampaignStatusTag status="planned" />
            <CampaignStatusTag status="in_progress" />
            <CampaignStatusTag status="closed" />
          </div>
          <div className="flex flex-wrap gap-2">
            <DeliveryStatusTag status="in_transport" />
            <DeliveryStatusTag status="delivered" />
            <DeliveryStatusTag status="cancelled" />
          </div>
          <div className="flex flex-wrap gap-2">
            <AttendanceTag status="awaiting" />
            <AttendanceTag status="present" />
            <AttendanceTag status="absent" />
          </div>
          <div className="flex flex-wrap gap-2">
            <ValueClassificationTag status="provisional" />
            <ValueClassificationTag status="final" />
          </div>
        </Demo>

        <Demo title="Sync stamps and records">
          <div className="flex flex-wrap gap-2">
            <SyncStamp state="local" />
            <SyncStamp state="sending" />
            <SyncStamp state="accepted" />
            <SyncStamp state="review" />
            <SyncStamp state="local" label="3 to send" />
          </div>
          <RecordCard sync="local" footer={<b>Trip 3 · 11:20</b>} />
          <RecordCard sync="sending" footer={<b>Trip 4 · 12:05</b>} />
          <RecordCard sync="accepted" footer={<b>Trip 2 · 09:05</b>} />
          <RecordCard sync="review" footer={<b>Trip 1 · 07:15</b>} />

          <RecordCard sync="local" footer={<span className="text-body text-muted">Weight not yet known</span>}>
            <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1.5">
              <b>Trip 3 · left 11:20</b>
              <DeliveryStatusTag status="in_transport" />
            </div>
            <div className="flex flex-wrap gap-x-3.5 gap-y-1 text-small text-muted">
              <span className="inline-flex items-center gap-1">
                <Users aria-hidden="true" className="size-[15px]" />
                António Gil
              </span>
              <span>12-AB-34</span>
            </div>
          </RecordCard>
          <RecordCard
            sync="accepted"
            to="/app/deliveries"
            footer={<span className="font-display text-[24px] leading-tight font-bold text-azeitona-600 tabular">4 215,50 kg</span>}
          >
            <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1.5">
              <b>Trip 2 · arrived 10:05</b>
              <DeliveryStatusTag status="delivered" />
            </div>
            <div className="flex flex-wrap gap-x-3.5 gap-y-1 text-small text-muted">
              <span className="inline-flex items-center gap-1">
                <Users aria-hidden="true" className="size-[15px]" />
                António Gil
              </span>
              <span>Ticket 18 442</span>
            </div>
          </RecordCard>
        </Demo>

        <Demo title="Cards, list rows and avatars">
          <Card>
            <p className="font-bold">Monday 14/12/2026</p>
            <p className="text-small text-muted">25 workers planned · 3 areas</p>
          </Card>
          <Card flush>
            <ul className="divide-y divide-line">
              <li>
                <ListRow
                  leading={<Avatar name="Maria Fernandes" />}
                  title="Maria Fernandes"
                  meta="Planned · Parcel 2 · 08:00–17:00"
                  to="/app/workers"
                />
              </li>
              <li>
                <ListRow
                  leading={<Avatar name="João Ribeiro" />}
                  title="João Ribeiro"
                  meta="Planned · Parcel 2 · machinery"
                  trailing={<AttendanceTag status="present" />}
                />
              </li>
              <li>
                <ListRow
                  leading={<Avatar name="Ana Sofia Costa" />}
                  title="Ana Sofia Costa"
                  meta="Not planned today"
                  trailing={<AttendanceTag status="absent" />}
                />
              </li>
              <li>
                <ListRow
                  leading={<MapPin aria-hidden="true" className="size-6 shrink-0 text-olival-600" />}
                  title="Cerro Alto · Parcels 1, 2"
                  meta="Picual · 12,4 ha"
                  to="/app/properties"
                />
              </li>
            </ul>
          </Card>
        </Demo>

        <Demo title="Stats and key values">
          <div className="grid grid-cols-1 gap-2.5 min-[300px]:grid-cols-2">
            <Stat value={14} caption="Deliveries counted" />
            <Stat value={58310} caption="kg assigned" tone="harvest" />
            <Stat value={18.42} caption="Yield %" />
            <Stat value={null} caption="kg assigned, trip 3" tone="harvest" />
          </div>
          <KeyValueList
            items={[
              { label: 'Planned start', value: '10/11/2026' },
              { label: 'Actual start', value: '12/11/2026' },
              { label: 'Planned end', value: '20/01/2027' },
              { label: 'Actual end', value: 'Not closed' },
              { label: 'Coverage', value: 'Cerro Alto · Parcels 1, 2; Los Llanos · whole property' },
            ]}
          />
        </Demo>

        <Demo title="Inline alerts">
          <InlineAlert tone="info" title="Weight not yet known">
            Add the weighing ticket when the cooperative sends it.
          </InlineAlert>
          <InlineAlert tone="warn" title="Hours missing">
            2 machinery workers on Parcel 2 have no start or end time.
          </InlineAlert>
          <InlineAlert tone="err" title="Campaign is closed">
            Reopen Harvest 2025 to record or correct work.
          </InlineAlert>
          <InlineAlert tone="ok" title="All attendance confirmed">
            25 of 25 workers for Monday 14/12/2026.
          </InlineAlert>
          <InlineAlert tone="warn" icon={CloudOff}>
            Offline. Your entries are kept on this phone.
          </InlineAlert>
        </Demo>

        <Demo title="Empty, loading and error states">
          <EmptyState
            headingLevel="h3"
            icon={Calendar}
            title="No plan for 15/12"
            action={<Button>Plan this day</Button>}
          >
            Plan who works where, or record the day directly without a plan.
          </EmptyState>
          <LoadingState label="Loading deliveries…" rows={2} />
          <div className="flex flex-col gap-2" aria-hidden="true">
            <Skeleton className="h-7 w-1/2" />
            <Skeleton className="h-4 w-3/4" />
          </div>
          <ErrorState
            headingLevel="h3"
            title="Couldn't load deliveries"
            action={
              <Button variant="secondary" icon={RefreshCw}>
                Try again
              </Button>
            }
          >
            The server did not answer. Trips saved on this phone are safe.
          </ErrorState>
        </Demo>

        <SheetsAndToasts />
      </section>
    </ToastProvider>
  )
}
