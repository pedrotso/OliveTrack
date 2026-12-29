import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  CURRENT_CLIENT_VERSION,
  CURRENT_PAYLOAD_VERSION,
  MAX_STORED_FILE_BYTES,
  attendanceBatchSaveSchema,
  calculatePeriodWorkedMinutes,
  computeCampaignIndicators,
  computeWorkerActivity,
  decimalFromCents,
  deliveryCreateSchema,
  formatHoursAndMinutes,
  parseWithSchema,
  resolveBusinessDate,
  resolveCanonicalAssignedWeightKg,
  sourceAttachmentCreateSchema,
  storedFileUploadMetaSchema,
  sumDecimals,
  sumPeriodsWorkedMinutes,
  ticketAdjustmentCreateSchema,
  validatePropertyOperationSet,
  validateSyncPullQuery,
  validateSyncPushRequest,
  workPeriodCorrectSchema,
  workPeriodCreateSchema,
  workPeriodDraftSchema,
  yieldAnalysisUpsertSchema,
} from '../dist/index.js'

const WS_ID = '00000000-0000-4000-8000-000000000001'
const PROP_1 = '00000000-0000-4000-8000-000000000010'
const PROP_2 = '00000000-0000-4000-8000-000000000011'
const PARCEL_1 = '00000000-0000-4000-8000-000000000020'
const CAMP_1 = '00000000-0000-4000-8000-000000000030'
const WORKER_A = '00000000-0000-4000-8000-000000000040'
const WORKER_B = '00000000-0000-4000-8000-000000000041'
const ASSIGN_1 = '00000000-0000-4000-8000-000000000050'
const ASSIGN_2 = '00000000-0000-4000-8000-000000000051'
const DEL_1 = '00000000-0000-4000-8000-000000000060'
const DEL_2 = '00000000-0000-4000-8000-000000000061'
const DEL_3 = '00000000-0000-4000-8000-000000000062'
const DEL_4 = '00000000-0000-4000-8000-000000000063'
const TICKET_1 = '00000000-0000-4000-8000-000000000070'
const TICKET_2 = '00000000-0000-4000-8000-000000000071'
const TICKET_3 = '00000000-0000-4000-8000-000000000072'
const TICKET_4 = '00000000-0000-4000-8000-000000000073'
const FILE_1 = '00000000-0000-4000-8000-000000000080'
const OP_1 = '00000000-0000-4000-8000-000000000090'

describe('Shared Zod Contracts & Validation Errors (P2.3)', () => {
  it('returns typed validation errors for invalid payloads', () => {
    const parsed = parseWithSchema(workPeriodCreateSchema, {
      assignmentId: ASSIGN_1,
      workerId: WORKER_A,
      actualStart: '2026-12-14T10:00:00+01:00',
      actualEnd: '2026-12-14T09:00:00+01:00',
      captureTimezone: 'Invalid/Timezone',
      taskCode: 'invalid_task',
    })
    assert.equal(parsed.ok, false)
    assert.equal(parsed.error.code, 'VALIDATION_ERROR')
    assert.ok(parsed.error.issues.length >= 2)
  })

  it('rejects duplicate workerId in attendance batch and requires correctionReason on work corrections', () => {
    const badBatch = parseWithSchema(attendanceBatchSaveSchema, {
      workDate: '2026-12-14',
      entries: [
        { workerId: WORKER_A, attendanceStatus: 'present', baseRevision: null },
        { workerId: WORKER_A, attendanceStatus: 'absent', baseRevision: 1 },
      ],
    })
    assert.equal(badBatch.ok, false)

    const badCorrection = parseWithSchema(workPeriodCorrectSchema, {
      baseRevision: 1,
      correctionReason: '   ',
      taskCode: 'machinery',
    })
    assert.equal(badCorrection.ok, false)

    const draftOk = parseWithSchema(workPeriodDraftSchema, {
      assignmentId: ASSIGN_1,
      workerId: WORKER_A,
      actualStart: '2026-12-14T08:00:00+01:00',
      actualEnd: null,
      captureTimezone: 'Europe/Madrid',
      taskCode: null,
    })
    assert.equal(draftOk.ok, true)
  })

  it('enforces delivery child minimums, EUR 2-decimal limits, file size 10 MB, and attachment exclusivity', () => {
    const emptyBatches = parseWithSchema(deliveryCreateSchema, {
      campaignId: CAMP_1,
      destinationName: 'Cooperativa San Isidro',
      transport: {
        driverWorkerId: WORKER_A,
        vehicleReference: '1234-ABC',
        departureAt: '2026-12-14T11:00:00+01:00',
      },
      batches: [],
    })
    assert.equal(emptyBatches.ok, false)

    const badEurScale = parseWithSchema(ticketAdjustmentCreateSchema, {
      ticketId: TICKET_1,
      adjustmentType: 'cleaning_fee',
      reportedValue: '12.345',
      unit: 'EUR',
    })
    assert.equal(badEurScale.ok, false)

    const badFile = parseWithSchema(storedFileUploadMetaSchema, {
      originalFilename: 'big.pdf',
      mediaType: 'application/pdf',
      byteSize: MAX_STORED_FILE_BYTES + 1,
    })
    assert.equal(badFile.ok, false)

    const zeroTargets = parseWithSchema(sourceAttachmentCreateSchema, {
      storedFileId: FILE_1,
    })
    assert.equal(zeroTargets.ok, false)

    const twoTargets = parseWithSchema(sourceAttachmentCreateSchema, {
      storedFileId: FILE_1,
      ticketId: TICKET_1,
      analysisId: DEL_1,
    })
    assert.equal(twoTargets.ok, false)

    const oneTarget = parseWithSchema(sourceAttachmentCreateSchema, {
      storedFileId: FILE_1,
      ticketId: TICKET_1,
    })
    assert.equal(oneTarget.ok, true)
  })

  it('enforces REL-07 payload version compatibility with recoverable rejection', () => {
    const validPush = validateSyncPushRequest({
      clientVersion: CURRENT_CLIENT_VERSION,
      payloadVersion: CURRENT_PAYLOAD_VERSION,
      deviceId: 'device-1',
      operations: [
        {
          operationId: OP_1,
          entityType: 'delivery',
          entityId: DEL_1,
          operationKind: 'create',
          baseRevision: null,
          dependsOn: [],
          recordedAt: '2026-12-14T12:00:00Z',
          payload: { destinationName: 'Almazara' },
        },
      ],
    })
    assert.equal(validPush.ok, true)

    const prevVersionPush = validateSyncPushRequest({
      clientVersion: '2026.11.1',
      payloadVersion: '2026-11-v1',
      deviceId: 'device-1',
      operations: [
        {
          operationId: OP_1,
          entityType: 'delivery',
          entityId: DEL_1,
          operationKind: 'delete',
          baseRevision: 1,
          dependsOn: [],
          recordedAt: '2026-12-14T12:00:00Z',
          payload: null,
        },
      ],
    })
    assert.equal(prevVersionPush.ok, true)

    const unsupportedPush = validateSyncPushRequest({
      clientVersion: '2024.01.0',
      payloadVersion: '2024-01-v1',
      deviceId: 'device-1',
      operations: [
        {
          operationId: OP_1,
          entityType: 'delivery',
          entityId: DEL_1,
          operationKind: 'create',
          baseRevision: null,
          dependsOn: [],
          recordedAt: '2026-12-14T12:00:00Z',
          payload: { destinationName: 'Almazara' },
        },
      ],
    })
    assert.equal(unsupportedPush.ok, false)
    assert.equal(unsupportedPush.error.code, 'UNSUPPORTED_PAYLOAD_VERSION')
    assert.equal(unsupportedPush.error.recoveryAction, 'refresh_and_recover')

    // Old client with obsolete/incompatible payload shape must still yield UNSUPPORTED_PAYLOAD_VERSION first
    const obsoleteShapePush = validateSyncPushRequest({
      payloadVersion: '2024-01-v1',
      legacyItems: [{ id: 123 }],
    })
    assert.equal(obsoleteShapePush.ok, false)
    assert.equal(obsoleteShapePush.error.code, 'UNSUPPORTED_PAYLOAD_VERSION')

    const unsupportedPull = validateSyncPullQuery({
      sinceCursor: '0',
      clientVersion: '2024.01.0',
      payloadVersion: '2024-01-v1',
      deviceId: 'device-1',
    })
    assert.equal(unsupportedPull.ok, false)
    assert.equal(unsupportedPull.error.code, 'UNSUPPORTED_PAYLOAD_VERSION')

    const obsoleteShapePull = validateSyncPullQuery({
      payloadVersion: '2024-01-v1',
      legacyCursor: 'abc',
    })
    assert.equal(obsoleteShapePull.ok, false)
    assert.equal(obsoleteShapePull.error.code, 'UNSUPPORTED_PAYLOAD_VERSION')
  })

  it('validates property permissions pairing and mandatory insurance operation', () => {
    const missingInsurance = validatePropertyOperationSet(['property.consult'])
    assert.equal(missingInsurance.ok, false)

    const partialFinancial = validatePropertyOperationSet([
      'document.insurance.consult',
      'indicator.financial.consult',
    ])
    assert.equal(partialFinancial.ok, false)

    const validFinancial = validatePropertyOperationSet([
      'document.insurance.consult',
      'indicator.financial.consult',
      'ticket.full.consult',
      'source_attachment.consult',
    ])
    assert.equal(validFinancial.ok, true)
  })
})

describe('Shared Calculation Rules (Section 6.4, BR-019, BR-020, BR-032..038)', () => {
  it('reproduces every counted working-time acceptance example from Section 6.4', () => {
    // 1. 08:00-18:00 no non-counted break -> 10h
    assert.equal(
      calculatePeriodWorkedMinutes(
        {
          workerId: WORKER_A,
          actualStart: '2026-12-14T08:00:00+01:00',
          actualEnd: '2026-12-14T18:00:00+01:00',
          taskCode: 'harvesting',
        },
        [],
      ),
      600,
    )

    // 2. 08:00-18:00 with counted 12:00-13:00 break -> 10h
    assert.equal(
      calculatePeriodWorkedMinutes(
        {
          workerId: WORKER_A,
          actualStart: '2026-12-14T08:00:00+01:00',
          actualEnd: '2026-12-14T18:00:00+01:00',
          taskCode: 'harvesting',
        },
        [
          {
            workerId: WORKER_A,
            breakStart: '2026-12-14T12:00:00+01:00',
            breakEnd: '2026-12-14T13:00:00+01:00',
            countsAsWork: true,
          },
        ],
      ),
      600,
    )

    // 3. 08:00-18:00 with non-counted 12:00-13:00 break -> 9h
    assert.equal(
      calculatePeriodWorkedMinutes(
        {
          workerId: WORKER_A,
          actualStart: '2026-12-14T08:00:00+01:00',
          actualEnd: '2026-12-14T18:00:00+01:00',
          taskCode: 'harvesting',
        },
        [
          {
            workerId: WORKER_A,
            breakStart: '2026-12-14T12:00:00+01:00',
            breakEnd: '2026-12-14T13:00:00+01:00',
            countsAsWork: false,
          },
        ],
      ),
      540,
    )

    // 4. Overlapping breaks of same worker use union (never double deducted)
    assert.equal(
      calculatePeriodWorkedMinutes(
        {
          workerId: WORKER_A,
          actualStart: '2026-12-14T08:00:00+01:00',
          actualEnd: '2026-12-14T18:00:00+01:00',
          taskCode: 'harvesting',
        },
        [
          {
            workerId: WORKER_A,
            breakStart: '2026-12-14T12:00:00+01:00',
            breakEnd: '2026-12-14T13:00:00+01:00',
            countsAsWork: false,
          },
          {
            workerId: WORKER_A,
            breakStart: '2026-12-14T12:30:00+01:00',
            breakEnd: '2026-12-14T13:30:00+01:00',
            countsAsWork: false,
          },
        ],
      ),
      510,
    )

    // 5. Overnight shift 22:00-02:00 -> 4 hours, associated with start date
    assert.equal(
      calculatePeriodWorkedMinutes(
        {
          workerId: WORKER_A,
          actualStart: '2026-12-14T22:00:00+01:00',
          actualEnd: '2026-12-15T02:00:00+01:00',
          taskCode: 'transport',
        },
        [],
      ),
      240,
    )
    assert.equal(
      resolveBusinessDate('2026-12-14T22:00:00+01:00', 'Europe/Madrid'),
      '2026-12-14',
    )

    // 6. Draft period without task -> null (incomplete)
    assert.equal(
      calculatePeriodWorkedMinutes(
        {
          workerId: WORKER_A,
          actualStart: '2026-12-14T08:00:00+01:00',
          actualEnd: '2026-12-14T10:00:00+01:00',
          taskCode: null,
        },
        [],
      ),
      null,
    )

    // 7. No per-period rounding: two 30-second periods sum to 1 minute
    assert.equal(
      sumPeriodsWorkedMinutes(
        [
          {
            workerId: WORKER_A,
            actualStart: '2026-12-14T08:00:00Z',
            actualEnd: '2026-12-14T08:00:30Z',
            taskCode: 'general',
          },
          {
            workerId: WORKER_A,
            actualStart: '2026-12-14T09:00:00Z',
            actualEnd: '2026-12-14T09:00:30Z',
            taskCode: 'general',
          },
        ],
        [],
      ),
      1,
    )

    assert.equal(formatHoursAndMinutes(450), '7 h 30 min')
    assert.equal(formatHoursAndMinutes(480), '8 h')
  })

  it('preserves decimal precision for canonical assigned weights and EUR sums (BR-032)', () => {
    assert.equal(sumDecimals(['0.1', '0.2']), '0.3')
    assert.equal(decimalFromCents(10n + 20n), '0.30')
    assert.equal(resolveCanonicalAssignedWeightKg({ assignedWeightKg: '929.5000' }), '929.5')
    assert.equal(resolveCanonicalAssignedWeightKg({ assignedWeightKg: null }), null)
    assert.equal(resolveCanonicalAssignedWeightKg({ assignedWeightKg: '0' }), null)
  })

  it('computes campaign indicators, weighted yield 19.33%, BR-038 filtering, and financial totals', () => {
    const res = computeCampaignIndicators({
      campaignId: CAMP_1,
      businessTimezone: 'Europe/Madrid',
      authorizedPropertyIds: 'all',
      canConsultFinancial: true,
      attendances: [
        { workerId: WORKER_A, workDate: '2026-12-14', attendanceStatus: 'present' },
        { workerId: WORKER_B, workDate: '2026-12-14', attendanceStatus: 'present' },
      ],
      assignments: [
        { id: ASSIGN_1, workerId: WORKER_A, campaignId: CAMP_1, propertyId: PROP_1, parcelId: PARCEL_1 },
        { id: ASSIGN_2, workerId: WORKER_B, campaignId: CAMP_1, propertyId: PROP_1, parcelId: null },
      ],
      workPeriods: [
        {
          id: 'p1',
          assignmentId: ASSIGN_1,
          workerId: WORKER_A,
          campaignId: CAMP_1,
          propertyId: PROP_1,
          actualStart: '2026-12-14T08:00:00+01:00',
          actualEnd: '2026-12-14T12:00:00+01:00',
          taskCode: 'harvesting',
        },
        {
          id: 'p2',
          assignmentId: ASSIGN_2,
          workerId: WORKER_B,
          campaignId: CAMP_1,
          propertyId: PROP_1,
          actualStart: '2026-12-14T08:00:00+01:00',
          actualEnd: '2026-12-14T12:00:00+01:00',
          taskCode: 'machinery',
        },
      ],
      breaks: [
        {
          workerId: WORKER_A,
          breakStart: '2026-12-14T10:00:00+01:00',
          breakEnd: '2026-12-14T10:30:00+01:00',
          countsAsWork: false,
        },
      ],
      deliveries: [
        {
          id: DEL_1,
          campaignId: CAMP_1,
          deliveryStatus: 'delivered',
          deliveredAt: '2026-12-14T15:00:00+01:00',
          batches: [{ propertyId: PROP_1, parcelId: PARCEL_1, knownWeightKg: null }],
        },
        {
          id: DEL_2,
          campaignId: CAMP_1,
          deliveryStatus: 'delivered',
          deliveredAt: '2026-12-14T16:00:00+01:00',
          batches: [
            { propertyId: PROP_1, parcelId: PARCEL_1, knownWeightKg: null },
            { propertyId: PROP_1, parcelId: null, knownWeightKg: null },
          ],
        },
        {
          id: DEL_3,
          campaignId: CAMP_1,
          deliveryStatus: 'in_transport',
          deliveredAt: null,
          batches: [{ propertyId: PROP_1, parcelId: PARCEL_1, knownWeightKg: null }],
        },
        {
          id: DEL_4,
          campaignId: CAMP_1,
          deliveryStatus: 'cancelled',
          deliveredAt: '2026-12-14T17:00:00+01:00',
          batches: [{ propertyId: PROP_1, parcelId: PARCEL_1, knownWeightKg: null }],
        },
      ],
      tickets: [
        { id: TICKET_1, deliveryId: DEL_1, assignedWeightKg: '1000' },
        { id: TICKET_2, deliveryId: DEL_2, assignedWeightKg: '500' },
        { id: TICKET_3, deliveryId: DEL_3, assignedWeightKg: '9999' },
        { id: TICKET_4, deliveryId: DEL_4, assignedWeightKg: '8888' },
      ],
      analyses: [
        { deliveryId: DEL_1, yieldPercentage: '20' },
        { deliveryId: DEL_2, yieldPercentage: '18' },
        { deliveryId: DEL_3, yieldPercentage: '30' },
      ],
      valuations: [
        { ticketId: TICKET_1, amount: '820.50', currency: 'EUR', valuationStatus: 'final' },
        { ticketId: TICKET_2, amount: '400.10', currency: 'EUR', valuationStatus: 'provisional' },
        { ticketId: TICKET_3, amount: '9000.00', currency: 'EUR', valuationStatus: 'final' },
        { ticketId: TICKET_4, amount: '9000.00', currency: 'EUR', valuationStatus: 'final' },
      ],
      generatedAt: '2026-12-14T18:00:00+01:00',
      lastSyncedAt: '2026-12-14T17:55:00+01:00',
    })

    assert.equal(res.workforce.workerCount, 2)
    assert.equal(res.workforce.workedDays, 1)
    assert.equal(res.workforce.totalMinutes, 450)
    assert.equal(res.deliveries.deliveredCount, 2)
    assert.equal(res.deliveries.inTransportCount, 1)
    assert.equal(res.deliveries.cancelledCount, 1)
    assert.equal(res.deliveries.assignedWeightKg, '1500')
    assert.equal(res.deliveries.weightedYieldDisplayPct, '19.33')
    assert.equal(res.deliveries.unallocatedMixedCount, 1)
    assert.equal(res.financial?.finalAmountEur, '820.50')
    assert.equal(res.financial?.provisionalAmountEur, '400.10')

    // Zero yield with valid positive weight is valid (not missing)
    const zeroYieldCheck = parseWithSchema(yieldAnalysisUpsertSchema, {
      deliveryId: DEL_1,
      yieldPercentage: '0',
    })
    assert.equal(zeroYieldCheck.ok, true)

    // Worker activity isolates properties outside manager scope
    const activity = computeWorkerActivity({
      workerId: WORKER_A,
      businessTimezone: 'Europe/Madrid',
      authorizedPropertyIds: [PROP_1],
      periods: [
        {
          id: 'p1',
          workerId: WORKER_A,
          campaignId: CAMP_1,
          propertyId: PROP_1,
          actualStart: '2026-12-14T08:00:00+01:00',
          actualEnd: '2026-12-14T12:00:00+01:00',
          taskCode: 'harvesting',
        },
        {
          id: 'p-other',
          workerId: WORKER_A,
          campaignId: CAMP_1,
          propertyId: PROP_2,
          actualStart: '2026-12-15T08:00:00+01:00',
          actualEnd: '2026-12-15T12:00:00+01:00',
          taskCode: 'general',
        },
      ],
      breaks: [],
      attendances: [
        { workerId: WORKER_A, workDate: '2026-12-14', attendanceStatus: 'present' },
        { workerId: WORKER_A, workDate: '2026-12-15', attendanceStatus: 'present' },
      ],
    })
    assert.equal(activity.totalMinutes, 240)
    assert.equal(activity.incompletePresenceDates.length, 0)
    assert.equal(WS_ID.length, 36)
  })
})
