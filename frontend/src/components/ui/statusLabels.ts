import type { AttendanceStatus, CampaignStatus, DeliveryStatus, ValueClassification } from '../../mocks/types'

// Visible text of each status tag, also for filters, summaries and screen-reader text.
export const campaignStatusLabels: Record<CampaignStatus, string> = {
  planned: 'Planned',
  in_progress: 'In progress',
  closed: 'Closed',
}

/** Only Delivered counts towards campaign totals (BR-038). */
export const deliveryStatusLabels: Record<DeliveryStatus, string> = {
  in_transport: 'In transport',
  delivered: 'Delivered',
  cancelled: 'Cancelled',
}

export const attendanceLabels: Record<AttendanceStatus, string> = {
  awaiting: 'To confirm',
  present: 'Present',
  absent: 'Absent',
}

export const valueClassificationLabels: Record<ValueClassification, string> = {
  provisional: 'Provisional',
  final: 'Final',
}
