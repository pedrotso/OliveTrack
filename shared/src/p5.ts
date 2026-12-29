import { z } from 'zod'

export const p5IdSchema = z.uuid()
export const p5DateSchema = z.iso.date()
export const p5DateTimeSchema = z.iso.datetime({ offset: true })
export const p5ClockTimeSchema = z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/)
export const p5DecimalSchema = z.string().regex(/^-?(?:0|[1-9]\d*)(?:\.\d+)?$/)
export const p5RevisionSchema = z.number().int().positive()

export const campaignStatusSchema = z.enum(['planned', 'in_progress', 'closed'])
export const persistedAttendanceStatusSchema = z.enum(['present', 'absent'])
export const deliveryStatusSchema = z.enum(['in_transport', 'delivered', 'cancelled'])
export const valueClassificationSchema = z.enum(['provisional', 'final'])
export const taskTypeSchema = z.enum(['harvesting', 'machinery', 'pruning', 'transport', 'general'])
export const officialIdTypeSchema = z.enum(['dni', 'nie', 'other'])

export type ID = string
export type ISODate = string
export type ISODateTime = string
export type ClockTime = string
export type CampaignStatus = z.infer<typeof campaignStatusSchema>
export type PersistedAttendanceStatus = z.infer<typeof persistedAttendanceStatusSchema>
export type DeliveryStatus = z.infer<typeof deliveryStatusSchema>
export type ValueClassification = z.infer<typeof valueClassificationSchema>
export type TaskType = z.infer<typeof taskTypeSchema>
export type OfficialIdType = z.infer<typeof officialIdTypeSchema>

const recordFields = {
  id: p5IdSchema,
  workspaceId: p5IdSchema,
  revision: p5RevisionSchema,
  createdAt: p5DateTimeSchema,
  updatedAt: p5DateTimeSchema,
}

const nullableText = z.string().trim().min(1).nullable()

export const p5PropertySchema = z.object({
  ...recordFields,
  name: z.string().trim().min(1),
  textualLocation: z.string().trim().min(1),
  declaredAreaHa: p5DecimalSchema.nullable(),
  oliveVarieties: z.array(z.string().trim().min(1)).nullable(),
  archivedAt: p5DateTimeSchema.nullable(),
})

const p5PropertyWriteFieldsSchema = z.object({
  name: z.string().trim().min(1),
  textualLocation: z.string().trim().min(1),
  declaredAreaHa: p5DecimalSchema.nullable(),
  oliveVarieties: z.array(z.string().trim().min(1)).nullable(),
})

export const p5PropertyCreateSchema = z.object({
  name: z.string().trim().min(1),
  textualLocation: z.string().trim().min(1),
  declaredAreaHa: p5DecimalSchema.nullable().optional().default(null),
  oliveVarieties: z.array(z.string().trim().min(1)).nullable().optional().default(null),
})

export const p5PropertyUpdateSchema = z.object({
  baseRevision: p5RevisionSchema,
  ...p5PropertyWriteFieldsSchema.partial().shape,
}).refine((property) => Object.keys(property).some((key) => key !== 'baseRevision'), {
  message: 'At least one property field must be provided.',
})

export const p5PropertyArchiveSchema = z.object({
  baseRevision: p5RevisionSchema,
})

export const p5ParcelSchema = z.object({
  ...recordFields,
  propertyId: p5IdSchema,
  name: z.string().trim().min(1),
  declaredAreaHa: p5DecimalSchema.nullable(),
  oliveVarieties: z.array(z.string().trim().min(1)).nullable(),
  archivedAt: p5DateTimeSchema.nullable(),
})

const p5ParcelWriteFieldsSchema = z.object({
  name: z.string().trim().min(1),
  declaredAreaHa: p5DecimalSchema.nullable(),
  oliveVarieties: z.array(z.string().trim().min(1)).nullable(),
})

export const p5ParcelCreateSchema = z.object({
  name: z.string().trim().min(1),
  declaredAreaHa: p5DecimalSchema.nullable().optional().default(null),
  oliveVarieties: z.array(z.string().trim().min(1)).nullable().optional().default(null),
})

export const p5ParcelUpdateSchema = z.object({
  baseRevision: p5RevisionSchema,
  ...p5ParcelWriteFieldsSchema.partial().shape,
}).refine((parcel) => Object.keys(parcel).some((key) => key !== 'baseRevision'), {
  message: 'At least one parcel field must be provided.',
})

export const p5ParcelArchiveSchema = z.object({
  baseRevision: p5RevisionSchema,
})

export const p5CampaignCoverageSchema = z.object({
  propertyId: p5IdSchema,
  parcelId: p5IdSchema.nullable(),
})

export const p5CampaignCoverageListSchema = z.array(p5CampaignCoverageSchema).min(1)
  .superRefine((coverage, ctx) => {
    const seen = new Set<string>()
    const propertiesWithWholeCoverage = new Set<string>()
    const propertiesWithParcelCoverage = new Set<string>()

    coverage.forEach((item, index) => {
      const key = `${item.propertyId}:${item.parcelId ?? 'all'}`
      if (seen.has(key)) {
        ctx.addIssue({
          code: "custom",
          path: [index],
          message: 'Campaign coverage entries must be unique.',
        })
      }
      seen.add(key)

      if (item.parcelId === null) {
        propertiesWithWholeCoverage.add(item.propertyId)
      } else {
        propertiesWithParcelCoverage.add(item.propertyId)
      }
    })

    for (const propertyId of propertiesWithWholeCoverage) {
      if (propertiesWithParcelCoverage.has(propertyId)) {
        ctx.addIssue({
          code: "custom",
          path: [],
          message: 'A property cannot have both whole-property and parcel coverage.',
        })
      }
    }
  })

export const p5CampaignSchema = z.object({
  ...recordFields,
  name: z.string().trim().min(1),
  plannedStartDate: p5DateSchema,
  actualStartDate: p5DateSchema.nullable(),
  actualEndDate: p5DateSchema.nullable(),
  archivedAt: p5DateTimeSchema.nullable(),
  lifecycleStatus: campaignStatusSchema,
  coverage: z.array(p5CampaignCoverageSchema),
})

export const p5CampaignCreateSchema = z.object({
  name: z.string().trim().min(1),
  plannedStartDate: p5DateSchema,
  coverage: p5CampaignCoverageListSchema,
})

export const p5CampaignUpdateSchema = z.object({
  baseRevision: p5RevisionSchema,
  name: z.string().trim().min(1).optional(),
  plannedStartDate: p5DateSchema.optional(),
  coverage: p5CampaignCoverageListSchema.optional(),
}).refine((campaign) => Object.keys(campaign).some((key) => key !== 'baseRevision'), {
  message: 'At least one campaign field must be provided.',
})

export const p5CampaignStartSchema = z.object({
  baseRevision: p5RevisionSchema,
  actualStartDate: p5DateSchema,
})

export const p5CampaignCloseSchema = z.object({
  baseRevision: p5RevisionSchema,
  actualEndDate: p5DateSchema,
})

const p5WorkerWriteFieldsSchema = z.object({
  fullName: z.string().trim().min(1),
  telephone: z.string().trim().min(1),
  officialIdType: officialIdTypeSchema,
  officialIdCountry: z.string().trim().min(1),
  officialIdNumber: z.string().trim().min(1),
  officialIdDescription: nullableText,
  fiscalId: nullableText,
  capabilityDescription: nullableText,
  notes: nullableText,
  canOperateMachinery: z.boolean(),
})

const p5WorkerFieldsSchema = z.object({
  ...recordFields,
  ...p5WorkerWriteFieldsSchema.shape,
  archivedAt: p5DateTimeSchema.nullable(),
})

const validateWorkerIdDescription = (
  worker: Pick<z.infer<typeof p5WorkerFieldsSchema>, 'officialIdType' | 'officialIdDescription'>,
  ctx: z.RefinementCtx,
) => {
  if (worker.officialIdType === 'other' && !worker.officialIdDescription) {
    ctx.addIssue({
      code: 'custom',
      path: ['officialIdDescription'],
      message: 'A description is required for an other official ID type.',
    })
  }
  if (worker.officialIdType !== 'other' && worker.officialIdDescription !== null) {
    ctx.addIssue({
      code: 'custom',
      path: ['officialIdDescription'],
      message: 'A description is only valid for an other official ID type.',
    })
  }
}

export const p5WorkerSchema = p5WorkerFieldsSchema.superRefine(validateWorkerIdDescription)

export const p5WorkerCreateSchema = p5WorkerFieldsSchema.omit({
  id: true,
  workspaceId: true,
  revision: true,
  createdAt: true,
  updatedAt: true,
  archivedAt: true,
}).superRefine(validateWorkerIdDescription)

export const p5WorkerUpdateSchema = z.object({
  baseRevision: p5RevisionSchema,
  ...p5WorkerWriteFieldsSchema.partial().shape,
}).refine((worker) => Object.keys(worker).some((key) => key !== 'baseRevision'), {
  message: 'At least one worker field must be provided.',
}).superRefine((worker, ctx) => {
  if (worker.officialIdType === 'other' && !worker.officialIdDescription) {
    ctx.addIssue({
      code: 'custom',
      path: ['officialIdDescription'],
      message: 'A description is required for an other official ID type.',
    })
  }
  if (
    worker.officialIdType !== undefined &&
    worker.officialIdType !== 'other' &&
    worker.officialIdDescription !== undefined &&
    worker.officialIdDescription !== null
  ) {
    ctx.addIssue({
      code: 'custom',
      path: ['officialIdDescription'],
      message: 'A description is only valid for an other official ID type.',
    })
  }
})

export const p5WorkerArchiveSchema = z.object({
  baseRevision: p5RevisionSchema,
})

const p5WorkBreakFieldsSchema = z.object({
  attendanceId: p5IdSchema,
  workerId: p5IdSchema,
  breakStart: p5DateTimeSchema,
  breakEnd: p5DateTimeSchema,
  captureTimezone: z.string().trim().min(1),
  countsAsWork: z.boolean(),
})

export const p5WorkBreakSchema = p5WorkBreakFieldsSchema.extend({
  ...recordFields,
}).refine((period) => Date.parse(period.breakEnd) > Date.parse(period.breakStart), {
  path: ['breakEnd'],
  message: 'Break end must be after its start.',
})

export const p5WorkBreakCreateSchema = p5WorkBreakFieldsSchema.refine(
  (period) => Date.parse(period.breakEnd) > Date.parse(period.breakStart),
  { path: ['breakEnd'], message: 'Break end must be after its start.' },
)

export const p5PlannedWorkPeriodSchema = z.object({
  ...recordFields,
  assignmentId: p5IdSchema,
  workerId: p5IdSchema,
  plannedStart: p5DateTimeSchema,
  plannedEnd: p5DateTimeSchema,
  captureTimezone: z.string().trim().min(1),
  taskCode: taskTypeSchema.nullable(),
}).refine((period) => Date.parse(period.plannedEnd) > Date.parse(period.plannedStart), {
  path: ['plannedEnd'],
  message: 'Planned period end must be after its start.',
})

export const p5PlannedBreakSchema = z.object({
  ...recordFields,
  assignmentId: p5IdSchema,
  workerId: p5IdSchema,
  breakStart: p5DateTimeSchema,
  breakEnd: p5DateTimeSchema,
  captureTimezone: z.string().trim().min(1),
  countsAsWork: z.boolean(),
}).refine((period) => Date.parse(period.breakEnd) > Date.parse(period.breakStart), {
  path: ['breakEnd'],
  message: 'Break end must be after its start.',
})

export const p5PlannedAssignmentSchema = z.object({
  ...recordFields,
  planId: p5IdSchema,
  workerId: p5IdSchema,
  propertyId: p5IdSchema,
  parcelId: p5IdSchema.nullable(),
  periods: z.array(p5PlannedWorkPeriodSchema),
  breaks: z.array(p5PlannedBreakSchema),
})

const p5PlannedPeriodInputSchema = z.object({
  plannedStart: p5DateTimeSchema,
  plannedEnd: p5DateTimeSchema,
  captureTimezone: z.string().trim().min(1).max(64),
  taskCode: taskTypeSchema.nullable(),
}).refine((period) => Date.parse(period.plannedEnd) > Date.parse(period.plannedStart), {
  path: ['plannedEnd'],
  message: 'Planned period end must be after its start.',
})

const p5PlannedBreakInputSchema = z.object({
  breakStart: p5DateTimeSchema,
  breakEnd: p5DateTimeSchema,
  captureTimezone: z.string().trim().min(1).max(64),
  countsAsWork: z.boolean(),
}).refine((pause) => Date.parse(pause.breakEnd) > Date.parse(pause.breakStart), {
  path: ['breakEnd'],
  message: 'Planned break end must be after its start.',
})

export const p5WorkPlanAssignmentInputSchema = z.object({
  workerId: p5IdSchema,
  propertyId: p5IdSchema,
  parcelId: p5IdSchema.nullable().default(null),
  periods: z.array(p5PlannedPeriodInputSchema),
  breaks: z.array(p5PlannedBreakInputSchema),
})

export const p5WorkPlanSaveSchema = z.object({
  baseRevision: p5RevisionSchema.nullable(),
  assignments: z.array(p5WorkPlanAssignmentInputSchema).min(1),
}).superRefine((input, ctx) => {
  const seen = new Set<string>()
  input.assignments.forEach((assignment, index) => {
    const key = `${assignment.workerId}:${assignment.propertyId}:${assignment.parcelId ?? 'all'}`
    if (seen.has(key)) {
      ctx.addIssue({
        code: 'custom',
        path: ['assignments', index],
        message: 'A worker can have only one assignment per work area in a daily plan.',
      })
    }
    seen.add(key)
  })
})

export const p5WorkPlanQuerySchema = z.object({
  campaignId: p5IdSchema.optional(),
  from: p5DateSchema.optional(),
  to: p5DateSchema.optional(),
}).refine((query) => query.from === undefined || query.to === undefined || query.from <= query.to, {
  path: ['to'],
  message: 'The end date must be on or after the start date.',
})

export const p5WorkPlanSchema = z.object({
  ...recordFields,
  campaignId: p5IdSchema,
  workDate: p5DateSchema,
  assignments: z.array(p5PlannedAssignmentSchema),
})

export const p5WorkPeriodSchema = z.object({
  ...recordFields,
  assignmentId: p5IdSchema,
  workerId: p5IdSchema,
  actualStart: p5DateTimeSchema,
  actualEnd: p5DateTimeSchema,
  captureTimezone: z.string().trim().min(1),
  taskCode: taskTypeSchema,
}).refine((period) => Date.parse(period.actualEnd) > Date.parse(period.actualStart), {
  path: ['actualEnd'],
  message: 'Work period end must be after its start.',
})

export const p5AttendanceSchema = z.object({
  ...recordFields,
  workerId: p5IdSchema,
  workDate: p5DateSchema,
  attendanceStatus: persistedAttendanceStatusSchema,
})

export const p5DeliverySchema = z.object({
  ...recordFields,
  campaignId: p5IdSchema,
  destinationName: z.string().trim().min(1),
  deliveredAt: p5DateTimeSchema.nullable(),
  cancelledAt: p5DateTimeSchema.nullable(),
  cancelledByUserId: p5IdSchema.nullable(),
  cancellationReason: nullableText,
  deliveryStatus: deliveryStatusSchema,
})

export const p5TransportRecordSchema = z.object({
  ...recordFields,
  deliveryId: p5IdSchema,
  driverWorkerId: p5IdSchema,
  vehicleReference: z.string().trim().min(1),
  departureAt: p5DateTimeSchema.nullable(),
  transportDocumentReference: nullableText,
  declaredOriginPropertyId: p5IdSchema.nullable(),
  declaredOriginParcelId: p5IdSchema.nullable(),
})

export const p5OliveBatchSchema = z.object({
  ...recordFields,
  deliveryId: p5IdSchema,
  propertyId: p5IdSchema,
  parcelId: p5IdSchema.nullable(),
  collectionOrigin: z.string().trim().min(1),
  knownWeightKg: p5DecimalSchema.nullable(),
  reportedVariety: nullableText,
  harvestingMethod: nullableText,
})

export const p5ReportedWeightSchema = z.object({
  label: z.string().trim().min(1),
  weightKg: p5DecimalSchema.nullable(),
  unit: z.string().trim().min(1).nullable(),
})

export const p5TicketSourceMetadataSchema = z.object({
  reference: nullableText,
  cooperative: nullableText,
  sharecropPct: p5DecimalSchema.nullable(),
  processingStart: p5DateTimeSchema.nullable(),
  processingEnd: p5DateTimeSchema.nullable(),
  printedDurationSec: z.number().int().nonnegative().nullable(),
  penaltyIncluded: z.boolean().nullable(),
  adjustments: nullableText,
})

export const p5WeighingTicketSchema = z.object({
  ...recordFields,
  deliveryId: p5IdSchema,
  assignedWeightKg: p5DecimalSchema.nullable(),
  reportedWeights: z.array(p5ReportedWeightSchema).nullable(),
  sourceMetadata: p5TicketSourceMetadataSchema.nullable(),
  sourceDate: p5DateSchema.nullable(),
  reportedDurationSeconds: z.number().int().nonnegative().nullable(),
  weighingStartedAt: p5DateTimeSchema.nullable(),
  weighingEndedAt: p5DateTimeSchema.nullable(),
  excessTimeValue: p5DecimalSchema.nullable(),
  excessTimeUnit: nullableText,
})

export const p5YieldAnalysisSourceMetadataSchema = z.object({
  reference: nullableText,
  entity: nullableText,
})

export const p5YieldAnalysisSchema = z.object({
  ...recordFields,
  deliveryId: p5IdSchema,
  yieldPercentage: p5DecimalSchema,
  analysisDate: p5DateSchema.nullable(),
  sourceMetadata: p5YieldAnalysisSourceMetadataSchema.nullable(),
})

export const p5TicketAdjustmentSchema = z.object({
  ...recordFields,
  ticketId: p5IdSchema,
  adjustmentType: z.string().trim().min(1),
  reportedValue: p5DecimalSchema,
  unit: z.string().trim().min(1),
  applicationStatus: nullableText,
})

export const p5StoredFileSchema = z.object({
  ...recordFields,
  storageKey: z.string().trim().min(1),
  originalFilename: z.string().trim().min(1),
  mediaType: z.string().trim().min(1),
  byteSize: z.number().int().nonnegative(),
  contentHash: nullableText,
  availableAt: p5DateTimeSchema.nullable(),
})

export const p5TicketValuationSchema = z.object({
  ...recordFields,
  ticketId: p5IdSchema,
  amount: p5DecimalSchema,
  currency: z.string().regex(/^[A-Z]{3}$/),
  valuationStatus: valueClassificationSchema,
  reportedDate: p5DateSchema.nullable(),
  sourceReference: nullableText,
  observations: nullableText,
})

export const p5TicketValuationCreateSchema = p5TicketValuationSchema.omit({
  id: true,
  workspaceId: true,
  revision: true,
  createdAt: true,
  updatedAt: true,
}).extend({
  reportedDate: p5DateSchema,
})

export type P5Property = z.infer<typeof p5PropertySchema>
export type P5PropertyCreate = z.infer<typeof p5PropertyCreateSchema>
export type P5PropertyUpdate = z.infer<typeof p5PropertyUpdateSchema>
export type P5Parcel = z.infer<typeof p5ParcelSchema>
export type P5ParcelCreate = z.infer<typeof p5ParcelCreateSchema>
export type P5ParcelUpdate = z.infer<typeof p5ParcelUpdateSchema>
export type P5Campaign = z.infer<typeof p5CampaignSchema>
export type P5CampaignCoverage = z.infer<typeof p5CampaignCoverageSchema>
export type P5CampaignCreate = z.infer<typeof p5CampaignCreateSchema>
export type P5CampaignUpdate = z.infer<typeof p5CampaignUpdateSchema>
export type P5CampaignStart = z.infer<typeof p5CampaignStartSchema>
export type P5CampaignClose = z.infer<typeof p5CampaignCloseSchema>
export type P5Worker = z.infer<typeof p5WorkerSchema>
export type P5WorkerCreate = z.infer<typeof p5WorkerCreateSchema>
export type P5WorkerUpdate = z.infer<typeof p5WorkerUpdateSchema>
export type P5Attendance = z.infer<typeof p5AttendanceSchema>
export type P5WorkBreak = z.infer<typeof p5WorkBreakSchema>
export type P5WorkPlan = z.infer<typeof p5WorkPlanSchema>
export type P5WorkPlanSave = z.infer<typeof p5WorkPlanSaveSchema>
export type P5WorkPlanQuery = z.infer<typeof p5WorkPlanQuerySchema>
export type P5WorkPeriod = z.infer<typeof p5WorkPeriodSchema>
export type P5Delivery = z.infer<typeof p5DeliverySchema>
export type P5TransportRecord = z.infer<typeof p5TransportRecordSchema>
export type P5OliveBatch = z.infer<typeof p5OliveBatchSchema>
export type P5WeighingTicket = z.infer<typeof p5WeighingTicketSchema>
export type P5YieldAnalysis = z.infer<typeof p5YieldAnalysisSchema>
export type P5TicketAdjustment = z.infer<typeof p5TicketAdjustmentSchema>
export type P5StoredFile = z.infer<typeof p5StoredFileSchema>
export type P5TicketValuation = z.infer<typeof p5TicketValuationSchema>
export type P5TicketValuationCreate = z.infer<typeof p5TicketValuationCreateSchema>
