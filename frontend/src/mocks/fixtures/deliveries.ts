// 8 deliveries (trips) to an invented cooperative, with weighing tickets, analyses and cooperative
// values. Only Delivered, non-cancelled deliveries count towards totals; unknown values stay null.
// Ticket and analysis numbers match the evidence files from scripts/gen-mock-evidence.mjs.
import type { Analysis, CooperativeValue, Delivery, WeighingTicket } from '../types'
import { campaignId } from './campaigns'
import type { FixtureContext } from './context'
import { fileId } from './files'
import { mockId, WS_MAIN, WS_SECOND } from './ids'
import { area } from './plans'
import { workerId } from './workers'

export const deliveryId = (n: number) => mockId('delivery', n)
export const ticketId = (n: number) => mockId('ticket', n)
export const analysisId = (n: number) => mockId('analysis', n)
export const valueId = (n: number) => mockId('value', n)

export const COOPERATIVE = 'Cooperativa Olivarera San Isidro (ficticia)'
const LAB = 'Laboratorio Agroanalítico Sierra Sur (ficticio)'

export function buildDeliveries({ meta, at }: FixtureContext): Delivery[] {
  const c1 = campaignId(1)
  const base = { destination: COOPERATIVE, cancellationReason: null }
  return [
    {
      ...meta(WS_MAIN, deliveryId(1), 'accepted', -4, 2), ...base,
      campaignId: c1, tripNumber: 1,
      sources: [{ area: area(1, 1), knownKg: 4200, origin: 'tree', variety: 'Picual' }],
      driverWorkerId: workerId(1), vehicle: 'E-0000-MCK', transportDocumentRef: 'DAT-26-0001',
      departedAt: at(-4, '09:20'), arrivedAt: at(-4, '09:55'), status: 'delivered',
    },
    {
      // Mixed sources: the ground olives were not weighed separately (unknown, not zero).
      ...meta(WS_MAIN, deliveryId(2), 'accepted', -3, 2), ...base,
      campaignId: c1, tripNumber: 2,
      sources: [
        { area: area(1, 2), knownKg: 2100, origin: 'tree', variety: 'Picual' },
        { area: area(2, 5), knownKg: null, origin: 'ground', variety: 'Hojiblanca' },
      ],
      driverWorkerId: workerId(2), vehicle: '0000 MCK', transportDocumentRef: 'DAT-26-0002',
      departedAt: at(-3, '08:50'), arrivedAt: at(-3, '09:30'), status: 'delivered',
    },
    {
      ...meta(WS_MAIN, deliveryId(3), 'review', -2, 3), ...base,
      campaignId: c1, tripNumber: 3,
      sources: [{ area: area(1, 2), knownKg: 3900, origin: 'tree', variety: 'Picual' }],
      driverWorkerId: workerId(1), vehicle: '0001 MCK', transportDocumentRef: null,
      departedAt: at(-2, '10:10'), arrivedAt: at(-2, '10:45'), status: 'delivered',
    },
    {
      ...meta(WS_MAIN, deliveryId(4), 'accepted', -2, 2),
      destination: COOPERATIVE,
      campaignId: c1, tripNumber: 4,
      sources: [{ area: area(2, 5), knownKg: null, origin: 'tree', variety: 'Hojiblanca' }],
      driverWorkerId: workerId(2), vehicle: '0000 MCK', transportDocumentRef: null,
      departedAt: at(-2, '15:30'), arrivedAt: null, status: 'cancelled',
      cancellationReason: 'Trailer puncture before leaving the farm; the load went in trip 5.',
    },
    {
      ...meta(WS_MAIN, deliveryId(5), 'sending', -1, 2), ...base,
      campaignId: c1, tripNumber: 5,
      sources: [{ area: area(1, 3), knownKg: 4500, origin: 'tree', variety: 'Hojiblanca' }],
      driverWorkerId: workerId(1), vehicle: '0000 MCK', transportDocumentRef: 'DAT-26-0005',
      departedAt: at(-1, '10:30'), arrivedAt: at(-1, '11:05'), status: 'delivered',
    },
    {
      // The second in-progress campaign.
      ...meta(WS_MAIN, deliveryId(6), 'accepted', -1, 2), ...base,
      campaignId: campaignId(2), tripNumber: 1,
      sources: [{ area: area(3), knownKg: 2900, origin: 'tree', variety: 'Picual' }],
      driverWorkerId: workerId(10), vehicle: 'E-0001-MCK', transportDocumentRef: 'DAT-26-0101',
      departedAt: at(-1, '16:40'), arrivedAt: at(-1, '17:20'), status: 'delivered',
    },
    {
      ...meta(WS_MAIN, deliveryId(7), 'accepted', 0, 1), ...base,
      campaignId: c1, tripNumber: 6,
      sources: [{ area: area(1, 3), knownKg: null, origin: 'tree', variety: 'Hojiblanca' }],
      driverWorkerId: workerId(1), vehicle: 'E-0000-MCK', transportDocumentRef: 'DAT-26-0006',
      departedAt: at(0, '09:40'), arrivedAt: null, status: 'in_transport',
    },
    {
      // Registered without coverage: only on this phone.
      ...meta(WS_MAIN, deliveryId(8), 'local', 0, 1), ...base,
      campaignId: c1, tripNumber: 7,
      sources: [
        { area: area(1, 1), knownKg: 1800, origin: 'mixed', variety: 'Picual' },
        { area: area(1, 3), knownKg: 950, origin: 'tree', variety: 'Hojiblanca' },
      ],
      driverWorkerId: workerId(2), vehicle: '0000 MCK', transportDocumentRef: null,
      departedAt: at(0, '10:15'), arrivedAt: null, status: 'in_transport',
    },
    {
      ...meta(WS_SECOND, deliveryId(901), 'accepted', -1, 2),
      destination: 'Cooperativa Agrícola Valle del Guadiana (ficticia)', cancellationReason: null,
      campaignId: campaignId(901), tripNumber: 1,
      sources: [{ area: area(901, 901), knownKg: 1650, origin: 'tree', variety: 'Arbequina' }],
      driverWorkerId: workerId(901), vehicle: '0002 MCK', transportDocumentRef: null,
      departedAt: at(-1, '15:10'), arrivedAt: at(-1, '15:50'), status: 'delivered',
    },
  ]
}

export function buildTickets({ meta, day, at }: FixtureContext): WeighingTicket[] {
  const base = { cooperative: COOPERATIVE }
  return [
    {
      ...meta(WS_MAIN, ticketId(1), 'accepted', -4), ...base,
      deliveryId: deliveryId(1), reference: 'TP-26-000412', ticketDate: day(-4),
      assignedKg: 4180, totalKg: 4215.5, sharecropPct: 100,
      processingStart: at(-4, '10:02'), processingEnd: at(-4, '10:08'), printedDurationSec: 360,
      penaltyIncluded: true, adjustments: 'Leaves and dirt: 35.5 kg (0.84 %).', evidenceIds: [fileId(1)],
    },
    {
      ...meta(WS_MAIN, ticketId(2), 'accepted', -3), ...base,
      deliveryId: deliveryId(2), reference: 'TP-26-000437', ticketDate: day(-3),
      assignedKg: 3010, totalKg: 3046, sharecropPct: 50,
      processingStart: at(-3, '09:41'), processingEnd: at(-3, '09:47'), printedDurationSec: 360,
      penaltyIncluded: false, adjustments: 'Ground olives penalty settled separately.', evidenceIds: [fileId(2)],
    },
    {
      // Photo is illegible: assigned kg and processing times unknown, penalty treatment unknown.
      ...meta(WS_MAIN, ticketId(3), 'review', -2, 2), ...base,
      deliveryId: deliveryId(3), reference: 'TP-26-000455', ticketDate: day(-2),
      assignedKg: null, totalKg: 3890, sharecropPct: 100,
      processingStart: null, processingEnd: null, printedDurationSec: null,
      penaltyIncluded: null, adjustments: null, evidenceIds: [fileId(6)],
    },
    {
      // Printed duration (6 min) does not match start and end (7 min): show it, do not fix it.
      ...meta(WS_MAIN, ticketId(4), 'sending', -1), ...base,
      deliveryId: deliveryId(5), reference: 'TP-26-000471', ticketDate: day(-1),
      assignedKg: 4520, totalKg: 4561, sharecropPct: 100,
      processingStart: at(-1, '11:15'), processingEnd: at(-1, '11:22'), printedDurationSec: 360,
      penaltyIncluded: false, adjustments: null, evidenceIds: [fileId(3)],
    },
    {
      ...meta(WS_MAIN, ticketId(5), 'local', 0), ...base,
      deliveryId: deliveryId(6), reference: 'TP-26-000478', ticketDate: day(-1),
      assignedKg: 2875, totalKg: 2902.5, sharecropPct: 75,
      processingStart: at(-1, '17:30'), processingEnd: at(-1, '17:35'), printedDurationSec: 300,
      penaltyIncluded: true, adjustments: null, evidenceIds: [fileId(7)],
    },
    {
      ...meta(WS_SECOND, ticketId(901), 'accepted', -1),
      cooperative: 'Cooperativa Agrícola Valle del Guadiana (ficticia)',
      deliveryId: deliveryId(901), reference: 'VG-26-0077', ticketDate: day(-1),
      assignedKg: 1630, totalKg: 1650, sharecropPct: 100,
      processingStart: null, processingEnd: null, printedDurationSec: null,
      penaltyIncluded: null, adjustments: null, evidenceIds: [],
    },
  ]
}

export function buildAnalyses({ meta, day }: FixtureContext): Analysis[] {
  return [
    { ...meta(WS_MAIN, analysisId(1), 'accepted', -4), deliveryId: deliveryId(1), reference: 'AN-26-1204', entity: LAB, analysisDate: day(-4), yieldPct: 21.4, evidenceIds: [fileId(4)] },
    // Yield not known yet: null, never 0.
    { ...meta(WS_MAIN, analysisId(2), 'sending', -3), deliveryId: deliveryId(2), reference: 'AN-26-1231', entity: LAB, analysisDate: day(-3), yieldPct: null, evidenceIds: [] },
    // Yield known but the ticket has no assigned kg: oil cannot be computed.
    { ...meta(WS_MAIN, analysisId(3), 'review', -2), deliveryId: deliveryId(3), reference: 'AN-26-1248', entity: LAB, analysisDate: day(-2), yieldPct: 19.8, evidenceIds: [fileId(5)] },
    { ...meta(WS_MAIN, analysisId(4), 'accepted', -1), deliveryId: deliveryId(5), reference: 'AN-26-1266', entity: LAB, analysisDate: day(-1), yieldPct: 22.1, evidenceIds: [fileId(8)] },
    { ...meta(WS_MAIN, analysisId(5), 'local', 0), deliveryId: deliveryId(6), reference: null, entity: LAB, analysisDate: null, yieldPct: 20.6, evidenceIds: [] },
  ]
}

export function buildValues({ meta, day }: FixtureContext): CooperativeValue[] {
  return [
    { ...meta(WS_MAIN, valueId(1), 'accepted', -1), ticketId: ticketId(1), amountEur: 3120.5, reportedDate: day(-1), classification: 'final', sourceRef: 'LIQ-26-0088', notes: null, evidenceIds: [fileId(9)] },
    { ...meta(WS_MAIN, valueId(2), 'sending', -2), ticketId: ticketId(2), amountEur: 1580, reportedDate: day(-2), classification: 'provisional', sourceRef: 'ANT-26-0131', notes: 'Advance payment; 50 % sharecrop.', evidenceIds: [fileId(10)] },
    // No value reported yet: amount null, never 0.
    { ...meta(WS_MAIN, valueId(3), 'review', -2), ticketId: ticketId(3), amountEur: null, reportedDate: null, classification: 'provisional', sourceRef: null, notes: 'Cooperative has not reported a value yet.', evidenceIds: [] },
    { ...meta(WS_MAIN, valueId(4), 'accepted', 0), ticketId: ticketId(4), amountEur: 3388.2, reportedDate: day(0), classification: 'final', sourceRef: 'LIQ-26-0095', notes: null, evidenceIds: [] },
    { ...meta(WS_MAIN, valueId(5), 'local', 0), ticketId: ticketId(5), amountEur: 1610, reportedDate: day(0), classification: 'provisional', sourceRef: null, notes: 'Read from the cooperative app; statement to follow.', evidenceIds: [] },
  ]
}
