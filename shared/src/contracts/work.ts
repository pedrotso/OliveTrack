import { z } from 'zod'
import {
  p5DateSchema,
  p5DateTimeSchema,
  p5IdSchema,
  p5RevisionSchema,
  persistedAttendanceStatusSchema,
  taskTypeSchema,
} from '../p5.js'

export function isValidIanaTimezone(value: string): boolean {
  const trimmed = value.trim()
  if (trimmed.length === 0) return false
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: trimmed })
    return true
  } catch {
    return false
  }
}

export const ianaTimezoneSchema = z
  .string()
  .trim()
  .min(1, 'Timezone is required.')
  .max(64)
  .refine(isValidIanaTimezone, {
    message: "Must be a valid IANA timezone identifier (e.g. 'Europe/Madrid').",
  })

export const attendanceUpsertInputSchema = z.object({
  workerId: p5IdSchema,
  workDate: p5DateSchema,
  attendanceStatus: persistedAttendanceStatusSchema,
  baseRevision: p5RevisionSchema.nullable().default(null),
})

export const attendanceBatchSaveSchema = z
  .object({
    workDate: p5DateSchema,
    entries: z
      .array(
        z.object({
          workerId: p5IdSchema,
          attendanceStatus: persistedAttendanceStatusSchema,
          baseRevision: p5RevisionSchema.nullable().default(null),
        }),
      )
      .min(1, 'At least one attendance decision is required.'),
    confirmContradictoryRemoval: z.boolean().optional().default(false),
  })
  .superRefine((batch, ctx) => {
    const seen = new Set<string>()
    batch.entries.forEach((entry, index) => {
      if (seen.has(entry.workerId)) {
        ctx.addIssue({
          code: 'custom',
          path: ['entries', index, 'workerId'],
          message: 'Duplicate workerId in daily attendance batch.',
        })
      }
      seen.add(entry.workerId)
    })
  })

export const actualWorkAssignmentSchema = z.object({
  id: p5IdSchema,
  workspaceId: p5IdSchema,
  revision: p5RevisionSchema,
  createdAt: p5DateTimeSchema,
  updatedAt: p5DateTimeSchema,
  attendanceId: p5IdSchema,
  workerId: p5IdSchema,
  campaignId: p5IdSchema,
  propertyId: p5IdSchema,
  parcelId: p5IdSchema.nullable(),
  sourceAssignmentId: p5IdSchema.nullable(),
  attendanceStatus: z.literal('present'),
})

export const actualWorkAssignmentCreateSchema = z.object({
  id: p5IdSchema.optional(),
  attendanceId: p5IdSchema,
  workerId: p5IdSchema,
  campaignId: p5IdSchema,
  propertyId: p5IdSchema,
  parcelId: p5IdSchema.nullable().default(null),
  sourceAssignmentId: p5IdSchema.nullable().default(null),
})

export const workPeriodCreateSchema = z
  .object({
    id: p5IdSchema.optional(),
    assignmentId: p5IdSchema,
    workerId: p5IdSchema,
    actualStart: p5DateTimeSchema,
    actualEnd: p5DateTimeSchema,
    captureTimezone: ianaTimezoneSchema,
    taskCode: taskTypeSchema,
  })
  .refine(
    (period) => Date.parse(period.actualEnd) > Date.parse(period.actualStart),
    {
      path: ['actualEnd'],
      message: 'Work period end must be after its start.',
    },
  )

/**
 * Draft-only representation for incomplete work intervals (FR-031(b)).
 * Must never be accepted as counted confirmed work until both actualEnd and taskCode are provided.
 */
export const workPeriodDraftSchema = z
  .object({
    id: p5IdSchema.optional(),
    assignmentId: p5IdSchema,
    workerId: p5IdSchema,
    actualStart: p5DateTimeSchema,
    actualEnd: p5DateTimeSchema.nullable(),
    captureTimezone: ianaTimezoneSchema,
    taskCode: taskTypeSchema.nullable(),
  })
  .refine(
    (period) =>
      period.actualEnd === null ||
      Date.parse(period.actualEnd) > Date.parse(period.actualStart),
    {
      path: ['actualEnd'],
      message: 'Work period end must be after its start.',
    },
  )

export const workPeriodCorrectSchema = z
  .object({
    baseRevision: p5RevisionSchema,
    correctionReason: z
      .string()
      .trim()
      .min(1, 'A correction reason is required.'),
    propertyId: p5IdSchema.optional(),
    parcelId: p5IdSchema.nullable().optional(),
    actualStart: p5DateTimeSchema.optional(),
    actualEnd: p5DateTimeSchema.optional(),
    captureTimezone: ianaTimezoneSchema.optional(),
    taskCode: taskTypeSchema.optional(),
  })
  .refine(
    (patch) =>
      patch.propertyId !== undefined ||
      patch.parcelId !== undefined ||
      patch.actualStart !== undefined ||
      patch.actualEnd !== undefined ||
      patch.captureTimezone !== undefined ||
      patch.taskCode !== undefined,
    {
      message: 'At least one corrected field must be provided.',
    },
  )
  .refine(
    (patch) =>
      patch.actualStart === undefined ||
      patch.actualEnd === undefined ||
      Date.parse(patch.actualEnd) > Date.parse(patch.actualStart),
    {
      path: ['actualEnd'],
      message: 'Work period end must be after its start.',
    },
  )

export const workBreakUpdateSchema = z
  .object({
    baseRevision: p5RevisionSchema,
    correctionReason: z.string().trim().min(1).optional(),
    breakStart: p5DateTimeSchema.optional(),
    breakEnd: p5DateTimeSchema.optional(),
    captureTimezone: ianaTimezoneSchema.optional(),
    countsAsWork: z.boolean().optional(),
  })
  .refine(
    (patch) =>
      patch.breakStart !== undefined ||
      patch.breakEnd !== undefined ||
      patch.captureTimezone !== undefined ||
      patch.countsAsWork !== undefined,
    {
      message: 'At least one break field must be provided.',
    },
  )
  .refine(
    (patch) =>
      patch.breakStart === undefined ||
      patch.breakEnd === undefined ||
      Date.parse(patch.breakEnd) > Date.parse(patch.breakStart),
    {
      path: ['breakEnd'],
      message: 'Break end must be after its start.',
    },
  )

export type AttendanceUpsertInput = z.infer<typeof attendanceUpsertInputSchema>
export type AttendanceBatchSave = z.infer<typeof attendanceBatchSaveSchema>
export type ActualWorkAssignment = z.infer<typeof actualWorkAssignmentSchema>
export type ActualWorkAssignmentCreate = z.infer<typeof actualWorkAssignmentCreateSchema>
export type WorkPeriodCreate = z.infer<typeof workPeriodCreateSchema>
export type WorkPeriodDraft = z.infer<typeof workPeriodDraftSchema>
export type WorkPeriodCorrect = z.infer<typeof workPeriodCorrectSchema>
export type WorkBreakUpdate = z.infer<typeof workBreakUpdateSchema>
