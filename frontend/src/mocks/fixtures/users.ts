// Workspaces and accounts. All people are invented; emails use the reserved example.test domain.
import type { Permission, User, Workspace } from '../types'
import { TIME_ZONE } from './context'
import { mockId, WS_MAIN, WS_SECOND } from './ids'

export const workspaces: Workspace[] = [
  { id: WS_MAIN, name: 'Olivar del Norte', timezone: TIME_ZONE },
  // Only proves that cached data never leaks between workspaces (P5.1 acceptance).
  { id: WS_SECOND, name: 'Finca Las Encinas', timezone: TIME_ZONE },
]

export const ALL_PERMISSIONS: Permission[] = [
  'properties.manage', 'campaigns.manage', 'workers.manage', 'plans.edit', 'work.record', 'work.correct',
  'deliveries.record', 'deliveries.correct', 'weighing.record', 'financial.view', 'financial.edit',
]

const p = (n: number) => mockId('property', n)

/** Main workspace first (owner first), then the second workspace's owner. */
export const users: User[] = [
  {
    id: mockId('user', 1),
    workspaceId: WS_MAIN,
    name: 'Carmen Ruiz Delgado',
    email: 'carmen.owner@example.test',
    role: 'owner',
    permissions: ALL_PERMISSIONS,
    propertyScope: 'all',
  },
  {
    // Consult only: sees two properties, can change nothing.
    id: mockId('user', 2),
    workspaceId: WS_MAIN,
    name: 'Javier Molina Ortega',
    email: 'javier.viewer@example.test',
    role: 'manager',
    permissions: [],
    propertyScope: [p(1), p(2)],
  },
  {
    // Field manager: workers, plans, attendance and actual work, corrections.
    id: mockId('user', 3),
    workspaceId: WS_MAIN,
    name: 'Lucía Fernández Prieto',
    email: 'lucia.field@example.test',
    role: 'manager',
    permissions: ['workers.manage', 'plans.edit', 'work.record', 'work.correct'],
    propertyScope: [p(1), p(2), p(3)],
  },
  {
    // Transport: deliveries, weighing tickets/analyses and the drivers' work, no money.
    // Records work but cannot correct it.
    id: mockId('user', 4),
    workspaceId: WS_MAIN,
    name: 'Andrés Navarro Gil',
    email: 'andres.deliveries@example.test',
    role: 'manager',
    permissions: ['work.record', 'deliveries.record', 'deliveries.correct', 'weighing.record'],
    propertyScope: [p(1), p(2), p(3), p(4)],
  },
  {
    // Financial: cooperative values only, on one property.
    id: mockId('user', 5),
    workspaceId: WS_MAIN,
    name: 'Marta Serrano Vidal',
    email: 'marta.finance@example.test',
    role: 'manager',
    permissions: ['financial.view', 'financial.edit'],
    propertyScope: [p(1)],
  },
  {
    id: mockId('user', 901),
    workspaceId: WS_SECOND,
    name: 'Tomás Ibáñez Roldán',
    email: 'tomas.owner@example.test',
    role: 'owner',
    permissions: ALL_PERMISSIONS,
    propertyScope: 'all',
  },
]
