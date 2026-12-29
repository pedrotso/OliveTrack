import { z } from 'zod'
import {
  p5DateSchema,
  p5DateTimeSchema,
  p5DecimalSchema,
  p5IdSchema,
  p5ReportedWeightSchema,
  p5RevisionSchema,
  p5TicketSourceMetadataSchema,
  p5YieldAnalysisSourceMetadataSchema,
  valueClassificationSchema,
} from '../p5.js'
import { hasAtMostDecimals, parseDecimalScaled } from '../calculations/precision.js'

const nullableText = z.string().trim().min(1).nullable()

export const positiveDecimalSchema = p5DecimalSchema.refine(
  (value) => parseDecimalScaled(value) > 0n,
  { message: 'Value must be greater than zero.' },
)

export const nonNegativeDecimalSchema = p5DecimalSchema.refine(
  (value) => parseDecimalScaled(value) >= 0n,
  { message: 'Value must not be negative.' },
)

export const moneyDecimalSchema = p5DecimalSchema.refine(
  (value) => parseDecimalScaled(value) >= 0n && hasAtMostDecimals(value, 2),
  { message: 'Monetary amounts must be non-negative with at most 2 decimal places.' },
)

export const collectionOriginSchema = z.enum(['tree', 'ground', 'mixed'])
export type CollectionOrigin = z.infer<typeof collectionOriginSchema>

export const transportRecordCreateInputSchema = z.object({
  id: p5IdSchema.optional(),
  driverWorkerId: p5IdSchema,
  vehicleReference: z.string().trim().min(1),
  departureAt: p5DateTimeSchema,
  transportDocumentReference: nullableText.optional().default(null),
  declaredOriginPropertyId: p5IdSchema.nullable().optional().default(null),
  declaredOriginParcelId: p5IdSchema.nullable().optional().default(null),
})

export const oliveBatchCreateInputSchema = z.object({
  id: p5IdSchema.optional(),
  propertyId: p5IdSchema,
  parcelId: p5IdSchema.nullable().default(null),
  collectionOrigin: collectionOriginSchema,
  knownWeightKg: positiveDecimalSchema.nullable().optional().default(null),
  reportedVariety: nullableText.optional().default(null),
  harvestingMethod: nullableText.optional().default(null),
})

export const deliveryCreateSchema = z.object({
  id: p5IdSchema.optional(),
  campaignId: p5IdSchema,
  destinationName: z.string().trim().min(1),
  deliveredAt: p5DateTimeSchema.nullable().optional().default(null),
  transport: transportRecordCreateInputSchema,
  batches: z
    .array(oliveBatchCreateInputSchema)
    .min(1, 'A delivery must include at least one olive batch.'),
}).refine(
  (delivery) =>
    delivery.deliveredAt === null ||
    Date.parse(delivery.deliveredAt) >= Date.parse(delivery.transport.departureAt),
  {
    path: ['deliveredAt'],
    message: 'Arrival time cannot be earlier than departure time.',
  },
)

export const deliveryUpdateSchema = z
  .object({
    baseRevision: p5RevisionSchema,
    correctionReason: nullableText.optional().default(null),
    destinationName: z.string().trim().min(1).optional(),
    transport: transportRecordCreateInputSchema.optional(),
    batches: z.array(oliveBatchCreateInputSchema).min(1).optional(),
  })
  .refine(
    (patch) =>
      patch.destinationName !== undefined ||
      patch.transport !== undefined ||
      patch.batches !== undefined,
    { message: 'At least one delivery field must be provided.' },
  )

export const deliveryArrivalConfirmSchema = z.object({
  baseRevision: p5RevisionSchema,
  deliveredAt: p5DateTimeSchema,
})

export const deliveryCancelSchema = z.object({
  baseRevision: p5RevisionSchema,
  cancellationReason: z
    .string()
    .trim()
    .min(1, 'A cancellation reason is required.'),
})

export const weighingTicketUpsertSchema = z
  .object({
    id: p5IdSchema.optional(),
    baseRevision: p5RevisionSchema.nullable().optional().default(null),
    deliveryId: p5IdSchema,
    assignedWeightKg: positiveDecimalSchema.nullable().optional().default(null),
    reportedWeights: z.array(p5ReportedWeightSchema).nullable().optional().default(null),
    sourceMetadata: p5TicketSourceMetadataSchema.nullable().optional().default(null),
    sourceDate: p5DateSchema.nullable().optional().default(null),
    reportedDurationSeconds: z.number().int().nonnegative().nullable().optional().default(null),
    weighingStartedAt: p5DateTimeSchema.nullable().optional().default(null),
    weighingEndedAt: p5DateTimeSchema.nullable().optional().default(null),
    excessTimeValue: nonNegativeDecimalSchema.nullable().optional().default(null),
    excessTimeUnit: nullableText.optional().default(null),
  })
  .refine(
    (ticket) =>
      ticket.weighingStartedAt === null ||
      ticket.weighingEndedAt === null ||
      Date.parse(ticket.weighingEndedAt) >= Date.parse(ticket.weighingStartedAt),
    {
      path: ['weighingEndedAt'],
      message: 'Weighing end time cannot be earlier than start time.',
    },
  )

export const tareDeductionModeSchema = z.discriminatedUnion('mode', [
  z.object({ mode: z.literal('none') }),
  z.object({ mode: z.literal('kg'), kg: nonNegativeDecimalSchema }),
  z.object({
    mode: z.literal('percent'),
    percent: p5DecimalSchema.refine(
      (v) => {
        const scaled = parseDecimalScaled(v)
        return scaled >= 0n && scaled <= 100n * 10_000_000_000n
      },
      { message: 'Tare percentage must be between 0 and 100.' },
    ),
  }),
  z.object({ mode: z.literal('monetary'), eur: moneyDecimalSchema }),
])

export const ticketAdjustmentCreateSchema = z
  .object({
    id: p5IdSchema.optional(),
    ticketId: p5IdSchema,
    adjustmentType: z.string().trim().min(1),
    reportedValue: nonNegativeDecimalSchema,
    unit: z.string().trim().min(1),
    applicationStatus: nullableText.optional().default(null),
  })
  .superRefine((adj, ctx) => {
    if (adj.unit.trim().toUpperCase() === 'EUR' && !hasAtMostDecimals(adj.reportedValue, 2)) {
      ctx.addIssue({
        code: 'custom',
        path: ['reportedValue'],
        message: 'EUR ticket adjustments must have at most 2 decimal places.',
      })
    }
  })

export const yieldPercentageSchema = p5DecimalSchema.refine(
  (value) => {
    const scaled = parseDecimalScaled(value)
    return scaled >= 0n && scaled <= 100n * 10_000_000_000n
  },
  { message: 'Yield percentage must be between 0 and 100.' },
)

export const yieldAnalysisUpsertSchema = z.object({
  id: p5IdSchema.optional(),
  baseRevision: p5RevisionSchema.nullable().optional().default(null),
  deliveryId: p5IdSchema,
  yieldPercentage: yieldPercentageSchema,
  analysisDate: p5DateSchema.nullable().optional().default(null),
  sourceMetadata: p5YieldAnalysisSourceMetadataSchema.nullable().optional().default(null),
})

export const ticketValuationUpdateSchema = z.object({
  baseRevision: p5RevisionSchema,
  amount: moneyDecimalSchema,
  currency: z.string().regex(/^[A-Z]{3}$/).default('EUR'),
  valuationStatus: valueClassificationSchema,
  reportedDate: p5DateSchema,
  sourceReference: nullableText.optional().default(null),
  observations: nullableText.optional().default(null),
  reclassificationConfirmed: z.boolean().optional().default(false),
})

export type TareDeductionInput = z.infer<typeof tareDeductionModeSchema>
export type DeliveryCreate = z.infer<typeof deliveryCreateSchema>
export type DeliveryUpdate = z.infer<typeof deliveryUpdateSchema>
export type DeliveryArrivalConfirm = z.infer<typeof deliveryArrivalConfirmSchema>
export type DeliveryCancel = z.infer<typeof deliveryCancelSchema>
export type WeighingTicketUpsert = z.infer<typeof weighingTicketUpsertSchema>
export type TicketAdjustmentCreate = z.infer<typeof ticketAdjustmentCreateSchema>
export type YieldAnalysisUpsert = z.infer<typeof yieldAnalysisUpsertSchema>
export type TicketValuationUpdate = z.infer<typeof ticketValuationUpdateSchema>
