// 25 workers (the USA-02 list test), plus 3 in the second workspace. Names are invented; document
// numbers use impossible patterns (99… / X99… / ZZ…) and phones the +34 600 000 0xx range.
import type { IdDocumentType, SyncState, Worker } from '../types'
import type { FixtureContext } from './context'
import { mockId, WS_MAIN, WS_SECOND } from './ids'

export const workerId = (n: number) => mockId('worker', n)

type Row = [
  n: number,
  fullName: string,
  doc: IdDocumentType | null,
  country: string | null,
  flags: { driver?: boolean; machinery?: boolean; inactive?: boolean; noPhone?: boolean },
  sync?: SyncState,
]

const fakeDocument = (doc: IdDocumentType | null, n: number): string | null => {
  const nn = String(n).padStart(2, '0')
  switch (doc) {
    case 'DNI':
    case 'NIF':
      return `990000${nn}T`
    case 'NIE':
      return `X99000${nn}Q`
    case 'passport':
      return `ZZ00000${nn}`
    case 'other':
      return `000000${nn} 0 ZZ0` // Portuguese citizen card layout; leading zeros kept as text.
    default:
      return null
  }
}

const rows: Row[] = [
  [1, 'Manuel Cortés Jiménez', 'DNI', 'ES', { driver: true, machinery: true }],
  [2, 'Rafael Ortiz Campos', 'DNI', 'ES', { driver: true }],
  [3, 'José Antonio Lara Moreno', 'DNI', 'ES', { machinery: true }],
  [4, 'Francisco Aguilar Peña', 'NIF', 'ES', { machinery: true }],
  [5, 'Antonio Romero Castillo', 'DNI', 'ES', {}],
  [6, 'Rosario Medina López', 'DNI', 'ES', {}],
  [7, 'Dolores Carmona Ruiz', 'NIF', 'ES', {}],
  [8, 'Juan Pedro Vílchez Sanz', 'DNI', 'ES', {}],
  [9, 'Ana Belén Expósito Mora', 'NIF', 'ES', {}],
  [10, 'Pedro Quesada Martos', 'DNI', 'ES', { driver: true }],
  [11, 'Youssef El Amrani', 'NIE', 'MA', {}],
  [12, 'Hamza Benali', 'NIE', 'MA', {}],
  [13, 'Fatima Zahra Ouali', 'NIE', 'MA', {}],
  [14, 'Mohamed Lahlou', 'passport', 'MA', {}],
  [15, 'Ion Vasilescu', 'NIE', 'RO', {}],
  [16, 'Mihai Dumitrache', 'NIE', 'RO', { machinery: true }],
  [17, 'Elena Stoicescu', 'passport', 'RO', {}],
  [18, 'João Pereira Lopes', 'other', 'PT', {}],
  [19, 'Rui Fernandes Costa', 'other', 'PT', {}],
  [20, 'Mamadou Ndiaye Sarr', 'passport', 'SN', { noPhone: true }],
  // Same document number as worker 5 typed by mistake: the server flagged it for review.
  [21, 'Carlos Gómez Herrera', 'DNI', 'ES', {}, 'review'],
  [22, 'Sergio Muñoz Delgado', 'DNI', 'ES', {}, 'sending'],
  // Registered in the field without coverage: no document yet, only on this phone.
  [23, 'Abdelkader Mansouri', null, 'MA', { noPhone: true }, 'local'],
  [24, 'Luis Herrera Pastor', 'DNI', 'ES', { driver: true, inactive: true }],
  [25, 'Encarnación Rubio Sáez', 'DNI', 'ES', { inactive: true }],
]

export function buildWorkers({ meta }: FixtureContext): Worker[] {
  const main = rows.map(([n, fullName, doc, country, flags, sync = 'accepted']): Worker => ({
    ...meta(WS_MAIN, workerId(n), sync, sync === 'accepted' ? -25 : 0),
    fullName,
    phone: flags.noPhone ? null : `+34 600 000 0${String(n).padStart(2, '0')}`,
    idNumber: n === 21 ? fakeDocument('DNI', 5) : fakeDocument(doc, n),
    idDocumentType: doc,
    country,
    isDriver: Boolean(flags.driver),
    canOperateMachinery: Boolean(flags.machinery),
    active: !flags.inactive,
  }))
  const second = ['Beatriz Calvo Nieto', 'Iván Prieto Lozano', 'Nuria Pascual Benito'].map((fullName, i): Worker => ({
    ...meta(WS_SECOND, workerId(901 + i), 'accepted', -12),
    fullName,
    phone: `+34 600 000 09${i + 1}`,
    idNumber: fakeDocument('DNI', 91 + i),
    idDocumentType: 'DNI',
    country: 'ES',
    isDriver: i === 0,
    canOperateMachinery: false,
    active: true,
  }))
  return [...main, ...second]
}
