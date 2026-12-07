import { BadgeCheck, Calendar, Check, Clock, Hourglass, Leaf, Lock, Truck, UserX, X, type LucideIcon } from 'lucide-react'
import type { AttendanceStatus, CampaignStatus, DeliveryStatus, ValueClassification } from '../../mocks/types'
import { attendanceLabels, campaignStatusLabels, deliveryStatusLabels, valueClassificationLabels } from './statusLabels'

interface TagStyle {
  icon: LucideIcon
  className: string
  /** Extra classes for the text only (the icon is never struck through). */
  textClassName?: string
}

/**
 * Square-ish tag for business states (campaign, delivery, attendance, value). The round SyncStamp is
 * reserved for synchronisation, so the two never look alike. Icon and text always carry the meaning.
 */
function Tag({ style, label, className = '' }: { style: TagStyle; label: string; className?: string }) {
  const { icon: Icon, className: styleClass, textClassName = '' } = style
  return (
    <span
      className={`inline-flex max-w-full items-center gap-1.5 rounded-lg border-2 px-2 py-0.5 text-[14px] leading-5 font-bold ${styleClass} ${className}`}
    >
      <Icon aria-hidden="true" className="size-4 shrink-0" />
      <span className={textClassName}>{label}</span>
    </span>
  )
}

const campaignStyles: Record<CampaignStatus, TagStyle> = {
  planned: { icon: Calendar, className: 'border-muted bg-surface text-muted' },
  in_progress: { icon: Leaf, className: 'border-transparent bg-azeite-500 text-ink' },
  closed: { icon: Lock, className: 'border-transparent bg-disabled text-muted' },
}

const deliveryStyles: Record<DeliveryStatus, TagStyle> = {
  in_transport: { icon: Truck, className: 'border-transparent bg-azeitona-100 text-azeitona-600' },
  delivered: { icon: Check, className: 'border-transparent bg-olival-100 text-olival-700' },
  cancelled: { icon: X, className: 'border-transparent bg-disabled text-muted', textClassName: 'line-through' },
}

const attendanceStyles: Record<AttendanceStatus, TagStyle> = {
  awaiting: { icon: Clock, className: 'border-muted bg-surface text-muted' },
  present: { icon: Check, className: 'border-transparent bg-olival-100 text-olival-700' },
  absent: { icon: UserX, className: 'border-transparent bg-ink text-white' },
}

const valueStyles: Record<ValueClassification, TagStyle> = {
  provisional: { icon: Hourglass, className: 'border-azeite-800 bg-azeite-100 text-azeite-800' },
  final: { icon: BadgeCheck, className: 'border-transparent bg-olival-100 text-olival-700' },
}

type TagProps<S extends string> = { status: S; className?: string }

/** Planned → In progress → Closed. */
export function CampaignStatusTag({ status, className }: TagProps<CampaignStatus>) {
  return <Tag style={campaignStyles[status]} label={campaignStatusLabels[status]} className={className} />
}

/** In transport, Delivered or Cancelled. Only Delivered counts towards totals (BR-038). */
export function DeliveryStatusTag({ status, className }: TagProps<DeliveryStatus>) {
  return <Tag style={deliveryStyles[status]} label={deliveryStatusLabels[status]} className={className} />
}

/** Attendance decision of a worker on one date. */
export function AttendanceTag({ status, className }: TagProps<AttendanceStatus>) {
  return <Tag style={attendanceStyles[status]} label={attendanceLabels[status]} className={className} />
}

/** Whether a cooperative value is provisional or final. */
export function ValueClassificationTag({ status, className }: TagProps<ValueClassification>) {
  return <Tag style={valueStyles[status]} label={valueClassificationLabels[status]} className={className} />
}
