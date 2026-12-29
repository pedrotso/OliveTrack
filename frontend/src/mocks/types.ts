// UI/mock view models remain intentionally distinct from normalized API contracts.
import type {
  CampaignStatus,
  ClockTime,
  DeliveryStatus,
  ID,
  ISODate,
  ISODateTime,
  PersistedAttendanceStatus,
  TaskType,
  ValueClassification,
} from '@app/shared'

export type {
  CampaignStatus,
  ClockTime,
  DeliveryStatus,
  ID,
  ISODate,
  ISODateTime,
  TaskType,
  ValueClassification,
} from '@app/shared'

/** Local confirmation is not central acceptance (USA-03, AOC-06). */
export type SyncState = 'local' | 'sending' | 'accepted' | 'review'

export interface SyncMeta {
  id: ID
  workspaceId: ID
  revision: number
  sync: SyncState
  updatedAt: ISODateTime
}

export interface Workspace {
  id: ID
  name: string
  timezone: string
}

export type UserRole = 'owner' | 'manager'

/** Operation permissions from Section 2.4 of the report. The owner has all of them. */
export type Permission =
  | 'properties.manage'
  | 'campaigns.manage'
  | 'workers.manage'
  | 'plans.edit'
  | 'work.record'
  | 'work.correct'
  | 'deliveries.record'
  | 'deliveries.correct'
  | 'weighing.record'
  | 'financial.view'
  | 'financial.edit'

export interface User {
  id: ID
  workspaceId: ID
  name: string
  email: string
  role: UserRole
  permissions: Permission[]
  /** Properties the user may act on; 'all' for the owner. */
  propertyScope: ID[] | 'all'
}

export interface Property extends SyncMeta {
  name: string
  municipality: string | null
  declaredAreaHa: number | null
  /** Full API variety list retained across edits; the P5 form currently shows location/area only. */
  oliveVarieties?: string[] | null
  archived: boolean
  notes: string | null
}

export interface Parcel extends SyncMeta {
  propertyId: ID
  name: string
  declaredAreaHa: number | null
  variety: string | null
  /** Full API variety list retained when the view model displays a single label. */
  varieties?: string[] | null
  archived: boolean
}

/** parcelIds null means the whole property. */
export interface CampaignCoverage {
  propertyId: ID
  parcelIds: ID[] | null
}

export interface Campaign extends SyncMeta {
  name: string
  status: CampaignStatus
  plannedStart: ISODate
  plannedEnd: ISODate | null
  actualStart: ISODate | null
  actualEnd: ISODate | null
  coverage: CampaignCoverage[]
  archived: boolean
}

export type IdDocumentType = 'NIF' | 'NIE' | 'DNI' | 'passport' | 'other'

export interface Worker extends SyncMeta {
  fullName: string
  phone: string | null
  /** Kept as text to preserve leading zeros. */
  idNumber: string | null
  idDocumentType: IdDocumentType | null
  country: string | null
  /** Optional profile notes added by the persistent worker contract. */
  notes?: string | null
  isDriver: boolean
  canOperateMachinery: boolean
  active: boolean
}

/** parcelId null means the whole property. */
export interface WorkArea {
  propertyId: ID
  parcelId: ID | null
}

/** A planned break is a time interval with an explicit work-counting rule. */
export interface PlannedBreak {
  start: ClockTime
  end: ClockTime
  countsAsWork: boolean
}

export interface PlanAssignment {
  workerId: ID
  area: WorkArea
  task: TaskType | null
  start: ClockTime | null
  end: ClockTime | null
  /** Presentation total retained for schedule summaries; `breaks` is the writable source. */
  breakMinutes: number | null
  breaks: PlannedBreak[]
}

/** A plan never counts as actual work in any indicator. */
export interface WorkPlan extends SyncMeta {
  campaignId: ID
  date: ISODate
  assignments: PlanAssignment[]
}

export type AttendanceStatus = PersistedAttendanceStatus | 'awaiting'

/** One shared decision per worker and date within the business. */
export interface Attendance extends SyncMeta {
  workerId: ID
  date: ISODate
  status: AttendanceStatus
}

export interface WorkBreak {
  start: ISODateTime
  end: ISODateTime
}

export interface WorkPeriod extends SyncMeta {
  campaignId: ID
  workerId: ID
  /** Start-based working date, also for periods that cross midnight. */
  date: ISODate
  area: WorkArea
  /** Null means the task is still missing: not a valid confirmed period. */
  task: TaskType | null
  start: ISODateTime
  end: ISODateTime | null
  breaks: WorkBreak[]
  correctedBy: ID | null
  correctionReason: string | null
}

export type CollectionOrigin = 'tree' | 'ground' | 'mixed'

export interface DeliverySource {
  area: WorkArea
  /** Unknown quantities stay null and unallocated, never zero. */
  knownKg: number | null
  origin: CollectionOrigin | null
  variety: string | null
}

export interface Delivery extends SyncMeta {
  campaignId: ID
  tripNumber: number
  sources: DeliverySource[]
  driverWorkerId: ID
  vehicle: string
  destination: string
  transportDocumentRef: string | null
  departedAt: ISODateTime
  arrivedAt: ISODateTime | null
  status: DeliveryStatus
  cancellationReason: string | null
}

export type UploadState = 'pending' | 'uploaded' | 'failed'

export interface EvidenceFile {
  id: ID
  workspaceId: ID
  kind: 'pdf' | 'image'
  fileName: string
  mimeType: 'application/pdf' | 'image/jpeg' | 'image/png'
  sizeBytes: number
  url: string
  upload: UploadState
}

/** At most one ticket per delivery. */
export interface WeighingTicket extends SyncMeta {
  deliveryId: ID
  reference: string | null
  cooperative: string | null
  ticketDate: ISODate | null
  /** KILOS ASIGNADOS: canonical accepted assigned kg. */
  assignedKg: number | null
  /** KILOS TOTALES: separate reported total. */
  totalKg: number | null
  /** MEDIANERIA percentage. */
  sharecropPct: number | null
  processingStart: ISODateTime | null
  processingEnd: ISODateTime | null
  printedDurationSec: number | null
  /** Null when the treatment of the penalty is unknown. */
  penaltyIncluded: boolean | null
  adjustments: string | null
  evidenceIds: ID[]
}

/** At most one analysis per delivery. */
export interface Analysis extends SyncMeta {
  deliveryId: ID
  reference: string | null
  entity: string | null
  analysisDate: ISODate | null
  /** Null when not yet known; never replaced by zero. */
  yieldPct: number | null
  evidenceIds: ID[]
}

export interface CooperativeValue extends SyncMeta {
  ticketId: ID
  amountEur: number | null
  reportedDate: ISODate | null
  classification: ValueClassification
  sourceRef: string | null
  notes: string | null
  evidenceIds: ID[]
}

/** Every collection the data layer serves, by name. */
export interface EntityMap {
  properties: Property
  parcels: Parcel
  campaigns: Campaign
  workers: Worker
  plans: WorkPlan
  attendance: Attendance
  workPeriods: WorkPeriod
  deliveries: Delivery
  tickets: WeighingTicket
  analyses: Analysis
  values: CooperativeValue
  files: EvidenceFile
}

export type EntityKind = keyof EntityMap
