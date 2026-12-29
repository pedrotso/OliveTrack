import { z } from 'zod'
import { p5DateSchema, p5DateTimeSchema, p5DecimalSchema, p5IdSchema, taskTypeSchema } from '../p5.js'

export const campaignIndicatorsQuerySchema = z
  .object({
    campaignId: p5IdSchema,
    from: p5DateSchema.optional(),
    to: p5DateSchema.optional(),
    propertyIds: z.array(p5IdSchema).optional(),
  })
  .refine(
    (query) =>
      query.from === undefined || query.to === undefined || query.from <= query.to,
    {
      path: ['to'],
      message: 'The end date must be on or after the start date.',
    },
  )

export const workerActivityQuerySchema = z
  .object({
    workerId: p5IdSchema,
    campaignId: p5IdSchema.optional(),
    from: p5DateSchema.optional(),
    to: p5DateSchema.optional(),
  })
  .refine(
    (query) =>
      query.from === undefined || query.to === undefined || query.from <= query.to,
    {
      path: ['to'],
      message: 'The end date must be on or after the start date.',
    },
  )

export const indicatorFreshnessSchema = z.object({
  generatedAt: p5DateTimeSchema,
  lastSyncedAt: p5DateTimeSchema.nullable(),
  isProvisional: z.boolean(),
  pendingLocalChanges: z.number().int().nonnegative(),
  partialScope: z.boolean(),
})

export const campaignIndicatorsResponseSchema = z.object({
  campaignId: p5IdSchema,
  workforce: z.object({
    workerCount: z.number().int().nonnegative(),
    workedDays: z.number().int().nonnegative(),
    totalMinutes: z.number().int().nonnegative(),
    minutesByWorker: z.record(p5IdSchema, z.number().int().nonnegative()),
    minutesByTask: z.record(taskTypeSchema, z.number().int().nonnegative()),
    incompleteAssignmentsCount: z.number().int().nonnegative(),
    incompletePeriodsCount: z.number().int().nonnegative(),
  }),
  deliveries: z.object({
    deliveredCount: z.number().int().nonnegative(),
    inTransportCount: z.number().int().nonnegative(),
    cancelledCount: z.number().int().nonnegative(),
    assignedWeightKg: p5DecimalSchema.nullable(),
    missingWeightCount: z.number().int().nonnegative(),
    weightedYieldPct: p5DecimalSchema.nullable(),
    weightedYieldDisplayPct: p5DecimalSchema.nullable(),
    missingAnalysisCount: z.number().int().nonnegative(),
    unallocatedMixedCount: z.number().int().nonnegative(),
  }),
  financial: z
    .object({
      finalAmountEur: p5DecimalSchema.nullable(),
      provisionalAmountEur: p5DecimalSchema.nullable(),
      missingValuationCount: z.number().int().nonnegative(),
      currency: z.literal('EUR'),
    })
    .nullable(),
  freshness: indicatorFreshnessSchema,
})

export type CampaignIndicatorsQuery = z.infer<typeof campaignIndicatorsQuerySchema>
export type WorkerActivityQuery = z.infer<typeof workerActivityQuerySchema>
export type IndicatorFreshness = z.infer<typeof indicatorFreshnessSchema>
export type CampaignIndicatorsResponse = z.infer<typeof campaignIndicatorsResponseSchema>
