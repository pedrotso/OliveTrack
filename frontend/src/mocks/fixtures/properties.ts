// 5 properties (one archived, one with unknown area, one without parcels) and 10 parcels across
// 4 properties, plus one property and parcel in the second workspace. Names are invented.
import type { ID, Parcel, Property, SyncMeta, SyncState } from '../types'
import type { FixtureContext } from './context'
import { mockId, WS_MAIN, WS_SECOND } from './ids'

export const propertyId = (n: number) => mockId('property', n)
export const parcelId = (n: number) => mockId('parcel', n)

export const propertyNames: Record<ID, string> = {
  [propertyId(1)]: 'Cortijo La Loma',
  [propertyId(2)]: 'Finca Los Almendros',
  [propertyId(3)]: 'Haza del Molino',
  [propertyId(4)]: 'Olivar de la Vega',
  [propertyId(5)]: 'Cortijo Viejo',
  [propertyId(901)]: 'Finca Las Encinas',
}

export function buildProperties({ meta }: FixtureContext): Property[] {
  const row = (n: number, ws: ID, fields: Omit<Property, keyof SyncMeta | 'name'>, sync: SyncState, offset = -30): Property => ({
    ...meta(ws, propertyId(n), sync, offset),
    name: propertyNames[propertyId(n)],
    ...fields,
  })
  return [
    row(1, WS_MAIN, { municipality: 'Úbeda (Jaén)', declaredAreaHa: 42.5, archived: false, notes: 'Main estate. Gate code with the field manager.' }, 'accepted'),
    row(2, WS_MAIN, { municipality: 'Baeza (Jaén)', declaredAreaHa: 18.25, archived: false, notes: null }, 'accepted'),
    // Area not declared yet: shown as unknown, never as 0 ha.
    row(3, WS_MAIN, { municipality: 'Martos (Jaén)', declaredAreaHa: null, archived: false, notes: 'Leased from 2026/27. Area pending survey.' }, 'sending', 0),
    row(4, WS_MAIN, { municipality: 'Mancha Real (Jaén)', declaredAreaHa: 6.8, archived: false, notes: null }, 'local', 0),
    // Archived and without parcels; still referenced by the closed campaign.
    row(5, WS_MAIN, { municipality: 'Jódar (Jaén)', declaredAreaHa: 12, archived: true, notes: 'Sold after the 2025/26 season.' }, 'review', -2),
    row(901, WS_SECOND, { municipality: 'Olivenza (Badajoz)', declaredAreaHa: 9.4, archived: false, notes: null }, 'accepted'),
  ]
}

export function buildParcels({ meta }: FixtureContext): Parcel[] {
  const row = (
    n: number, property: number, name: string, declaredAreaHa: number | null, variety: string | null,
    sync: SyncState, archived = false, ws: ID = WS_MAIN,
  ): Parcel => ({
    ...meta(ws, parcelId(n), sync, sync === 'accepted' ? -30 : 0),
    propertyId: propertyId(property),
    name,
    declaredAreaHa,
    variety,
    archived,
  })
  return [
    row(1, 1, 'Loma Alta', 14.2, 'Picual', 'accepted'),
    row(2, 1, 'Cañada Honda', 11.8, 'Picual', 'accepted'),
    row(3, 1, 'El Pozo', 9.5, 'Hojiblanca', 'accepted'),
    row(4, 1, 'Los Olmos', 7, 'Arbequina', 'accepted', true),
    row(5, 2, 'Almendro Viejo', 8.15, 'Hojiblanca', 'accepted'),
    row(6, 2, 'La Rambla', 6.1, 'Picual', 'accepted'),
    row(7, 2, 'Cerro Blanco', 4, 'Cornicabra', 'local'),
    row(8, 3, 'Molino Norte', 5.3, 'Picual', 'accepted'),
    // Unknown area and variety: both stay null.
    row(9, 3, 'Molino Sur', null, null, 'sending'),
    row(10, 4, 'La Vega', 6.8, 'Arbequina', 'review'),
    row(901, 901, 'Encinar', 9.4, 'Arbequina', 'accepted', false, WS_SECOND),
  ]
}
