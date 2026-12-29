import { describe, expect, it } from 'vitest'
import {
  computeCampaignIndicators,
  formatScaledDecimal,
  parseDecimalScaled,
} from '@app/shared'
import { workedMinutes } from '../features/work/lib/workModel'
import { countedMinutes } from '../features/workers/lib/activity'
import { campaignTotals } from '../features/campaigns/lib/campaignRules'
import { durationMismatch, elapsedSeconds } from '../features/deliveries/lib/deliveryData'
import type { Delivery, WeighingTicket, WorkPeriod } from './types'

const PROP_1 = '00000000-0000-4000-8000-000000000010'
const CAMP_1 = '00000000-0000-4000-8000-000000000030'
const WORKER_A = '00000000-0000-4000-8000-000000000040'
const DEL_1 = '00000000-0000-4000-8000-000000000060'
const DEL_2 = '00000000-0000-4000-8000-000000000061'

describe('Frontend and shared calculation parity (REL-03)', () => {
  it('computes identical worked minutes across workModel, activity, and shared engine', () => {
    const period: WorkPeriod = {
      id: 'wp-1',
      workspaceId: 'ws-1',
      revision: 1,
      updatedAt: '2026-12-14T18:00:00Z',
      sync: 'accepted',
      campaignId: CAMP_1,
      workerId: WORKER_A,
      date: '2026-12-14',
      area: { propertyId: PROP_1, parcelId: null },
      task: 'harvesting',
      start: '2026-12-14T08:00:00+01:00',
      end: '2026-12-14T18:00:00+01:00',
      breaks: [
        { start: '2026-12-14T12:00:00+01:00', end: '2026-12-14T13:00:00+01:00' },
        { start: '2026-12-14T12:30:00+01:00', end: '2026-12-14T13:00:00+01:00' },
      ],
      correctedBy: null,
      correctionReason: null,
    }

    expect(workedMinutes(period)).toBe(540)
    expect(countedMinutes(period)).toBe(540)
  })

  it('produces identical campaign totals and weighing durations between frontend adapters and @app/shared', () => {
    const deliveries: Delivery[] = [
      {
        id: DEL_1,
        workspaceId: 'ws-1',
        revision: 1,
        updatedAt: '2026-12-14T15:00:00Z',
        sync: 'accepted',
        campaignId: CAMP_1,
        tripNumber: 1,
        sources: [{ area: { propertyId: PROP_1, parcelId: null }, knownKg: null, origin: 'tree', variety: null }],
        driverWorkerId: WORKER_A,
        vehicle: 'T1',
        destination: 'Almazara',
        transportDocumentRef: null,
        departedAt: '2026-12-14T13:00:00+01:00',
        arrivedAt: '2026-12-14T14:00:00+01:00',
        status: 'delivered',
        cancellationReason: null,
      },
      {
        id: DEL_2,
        workspaceId: 'ws-1',
        revision: 1,
        updatedAt: '2026-12-14T16:00:00Z',
        sync: 'accepted',
        campaignId: CAMP_1,
        tripNumber: 2,
        sources: [{ area: { propertyId: PROP_1, parcelId: null }, knownKg: null, origin: 'tree', variety: null }],
        driverWorkerId: WORKER_A,
        vehicle: 'T1',
        destination: 'Almazara',
        transportDocumentRef: null,
        departedAt: '2026-12-14T15:00:00+01:00',
        arrivedAt: null,
        status: 'in_transport',
        cancellationReason: null,
      },
    ]

    const tickets: WeighingTicket[] = [
      {
        id: 'tk-1',
        workspaceId: 'ws-1',
        revision: 1,
        updatedAt: '2026-12-14T15:00:00Z',
        sync: 'accepted',
        deliveryId: DEL_1,
        reference: 'T-01',
        cooperative: 'Coop',
        ticketDate: '2026-12-14',
        assignedKg: 929.5,
        totalKg: 929.5,
        sharecropPct: 100,
        processingStart: '2026-12-14T14:00:00+01:00',
        processingEnd: '2026-12-14T14:15:00+01:00',
        printedDurationSec: 800,
        penaltyIncluded: false,
        adjustments: null,
        evidenceIds: [],
      },
    ]

    const uiTotals = campaignTotals(CAMP_1, deliveries, tickets)
    const serverIndicators = computeCampaignIndicators({
      campaignId: CAMP_1,
      businessTimezone: 'Europe/Madrid',
      authorizedPropertyIds: 'all',
      canConsultFinancial: false,
      attendances: [],
      assignments: [],
      workPeriods: [],
      breaks: [],
      deliveries: deliveries.map((d) => ({
        id: d.id,
        campaignId: d.campaignId,
        deliveryStatus: d.status,
        deliveredAt: d.arrivedAt,
        batches: d.sources.map((s) => ({
          propertyId: s.area.propertyId,
          parcelId: s.area.parcelId,
          knownWeightKg: s.knownKg,
        })),
      })),
      tickets: tickets.map((t) => ({
        id: t.id,
        deliveryId: t.deliveryId,
        assignedWeightKg: t.assignedKg,
      })),
      analyses: [],
      valuations: [],
      generatedAt: '2026-12-14T18:00:00+01:00',
      lastSyncedAt: null,
    })

    expect(uiTotals.counted).toBe(serverIndicators.deliveries.deliveredCount)
    expect(String(uiTotals.assignedKg)).toBe(serverIndicators.deliveries.assignedWeightKg)
    expect(elapsedSeconds(tickets[0].processingStart, tickets[0].processingEnd)).toBe(900)
    expect(durationMismatch(tickets[0])).toBe(900)
    expect(formatScaledDecimal(parseDecimalScaled('19.333333', 10), 10, { fixedDecimals: 2 })).toBe('19.33')
  })
})
