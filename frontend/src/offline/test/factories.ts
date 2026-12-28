import type { Attendance, Delivery, EvidenceFile, ID, Property, WeighingTicket, Worker } from '../../mocks/types'
import { closeLocalDatabases } from '../db'
import { createLocalRepository, type LocalRepository } from '../localRepository'

export const WORKSPACE = 'ws-test-1'

export function freshUser(): ID {
  return `user-${crypto.randomUUID()}`
}

export function freshRepository(userId: ID = freshUser(), now: () => Date = () => new Date()): LocalRepository {
  return createLocalRepository({ userId, now })
}

export async function resetDatabases(): Promise<void> {
  closeLocalDatabases()
}

const base = (id: ID, workspaceId: ID = WORKSPACE) => ({
  id,
  workspaceId,
  revision: 0,
  sync: 'accepted' as const,
  updatedAt: '2026-12-01T10:00:00.000Z',
})

export function makeWorker(id: ID, workspaceId?: ID): Worker {
  return {
    ...base(id, workspaceId),
    fullName: 'Worker ' + id,
    phone: null,
    idNumber: '99000001T',
    idDocumentType: 'DNI',
    country: 'ES',
    isDriver: false,
    canOperateMachinery: false,
    active: true,
  }
}

export function makeProperty(id: ID, workspaceId?: ID): Property {
  return { ...base(id, workspaceId), name: 'Property ' + id, municipality: null, declaredAreaHa: null, archived: false, notes: null }
}

export function makeAttendance(id: ID, workerId: ID): Attendance {
  return { ...base(id), workerId, date: '2026-12-02', status: 'present' }
}

export function makeDelivery(id: ID, driverWorkerId: ID): Delivery {
  return {
    ...base(id),
    campaignId: 'campaign-1',
    tripNumber: 1,
    sources: [],
    driverWorkerId,
    vehicle: 'XX-00-00',
    destination: 'Cooperative',
    transportDocumentRef: null,
    departedAt: '2026-12-02T08:00:00.000Z',
    arrivedAt: null,
    status: 'in_transport',
    cancellationReason: null,
  }
}

export function makeTicket(id: ID, deliveryId: ID): WeighingTicket {
  return {
    ...base(id),
    deliveryId,
    reference: null,
    cooperative: null,
    ticketDate: null,
    assignedKg: null,
    totalKg: null,
    sharecropPct: null,
    processingStart: null,
    processingEnd: null,
    printedDurationSec: null,
    penaltyIncluded: null,
    adjustments: null,
    evidenceIds: [],
  }
}

export function makeEvidenceFile(id: ID): EvidenceFile {
  return { id, workspaceId: WORKSPACE, kind: 'pdf', fileName: 'file.pdf', mimeType: 'application/pdf', sizeBytes: 10, url: '/files/test.pdf', upload: 'uploaded' }
}
