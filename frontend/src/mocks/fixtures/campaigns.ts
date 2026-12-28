// 5 campaigns: 2 planned, 2 in progress, 1 closed. Coverage by whole property (parcelIds null)
// and by selected parcels. Campaign 1 is the main in-progress campaign used by plans and work.
import type { Campaign } from '../types'
import type { FixtureContext } from './context'
import { mockId, WS_MAIN, WS_SECOND } from './ids'
import { parcelId, propertyId } from './properties'

export const campaignId = (n: number) => mockId('campaign', n)

export function buildCampaigns({ meta, day }: FixtureContext): Campaign[] {
  return [
    {
      ...meta(WS_MAIN, campaignId(1), 'accepted', -21, 3),
      name: '2026/27 Loma y Almendros',
      status: 'in_progress',
      plannedStart: day(-23),
      plannedEnd: day(60),
      actualStart: day(-21),
      actualEnd: null,
      coverage: [
        { propertyId: propertyId(1), parcelIds: null },
        { propertyId: propertyId(2), parcelIds: [parcelId(5), parcelId(6)] },
      ],
      archived: false,
    },
    {
      ...meta(WS_MAIN, campaignId(2), 'sending', -5, 2),
      // Started before Loma y Almendros, so the shell opens on the main campaign by default
      // (the in-progress campaign with the latest start), where today's plan and work are.
      name: '2026/27 Haza del Molino',
      status: 'in_progress',
      plannedStart: day(-30),
      plannedEnd: day(25),
      actualStart: day(-28),
      actualEnd: null,
      coverage: [{ propertyId: propertyId(3), parcelIds: null }],
      archived: false,
    },
    {
      ...meta(WS_MAIN, campaignId(3), 'local', 0),
      name: '2026/27 Vega (late harvest)',
      status: 'planned',
      plannedStart: day(10),
      plannedEnd: day(40),
      actualStart: null,
      actualEnd: null,
      coverage: [{ propertyId: propertyId(4), parcelIds: [parcelId(10)] }],
      archived: false,
    },
    {
      ...meta(WS_MAIN, campaignId(4), 'review', -3),
      name: '2027/28 Loma Alta and Cañada Honda',
      status: 'planned',
      plannedStart: day(330),
      // End not decided yet.
      plannedEnd: null,
      actualStart: null,
      actualEnd: null,
      coverage: [{ propertyId: propertyId(1), parcelIds: [parcelId(1), parcelId(2)] }],
      archived: false,
    },
    {
      ...meta(WS_MAIN, campaignId(5), 'accepted', -280, 5),
      name: '2025/26 Loma and Cortijo Viejo',
      status: 'closed',
      plannedStart: day(-370),
      plannedEnd: day(-290),
      actualStart: day(-366),
      actualEnd: day(-284),
      coverage: [
        { propertyId: propertyId(1), parcelIds: null },
        { propertyId: propertyId(5), parcelIds: null },
      ],
      archived: false,
    },
    {
      ...meta(WS_SECOND, campaignId(901), 'accepted', -10),
      name: '2026/27 Las Encinas',
      status: 'in_progress',
      plannedStart: day(-12),
      plannedEnd: day(30),
      actualStart: day(-10),
      actualEnd: null,
      coverage: [{ propertyId: propertyId(901), parcelIds: null }],
      archived: false,
    },
  ]
}
