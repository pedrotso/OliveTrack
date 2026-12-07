// Deterministic UUID-shaped ids, so links to mock records stay stable across reloads and resets.
// The first block names the entity, the last block the record: e.g. worker 23 is
// d0000000-0000-4000-8000-000000000023. Numbers 900+ belong to the second workspace.
import type { ID } from '../types'

const prefixes = {
  workspace: 'a0000000',
  user: 'a1000000',
  property: 'b0000000',
  parcel: 'b1000000',
  campaign: 'c0000000',
  worker: 'd0000000',
  plan: 'e0000000',
  attendance: 'e1000000',
  workPeriod: 'e2000000',
  delivery: 'f0000000',
  ticket: 'f1000000',
  analysis: 'f2000000',
  value: 'f3000000',
  file: 'f4000000',
} as const

export function mockId(entity: keyof typeof prefixes, n: number): ID {
  return `${prefixes[entity]}-0000-4000-8000-${String(n).padStart(12, '0')}`
}

export const WS_MAIN = mockId('workspace', 1)
export const WS_SECOND = mockId('workspace', 2)

/** Key records other packages and tests can link to. */
export const keyIds = {
  ownerUser: mockId('user', 1),
  mainCampaign: mockId('campaign', 1),
  /** Delivered, with ticket, analysis, final cooperative value and PDF evidence. */
  deliveredDelivery: mockId('delivery', 1),
  /** Created offline, still only on the phone (sync 'local'). */
  localWorker: mockId('worker', 23),
  localDelivery: mockId('delivery', 8),
}
