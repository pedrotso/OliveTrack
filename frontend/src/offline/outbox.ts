import type { SyncState } from '../mocks/types'
import { LocalStoreError, type OutboxOperation, type OutboxState } from './types'

const TRANSITIONS: Record<OutboxState, readonly OutboxState[]> = {
  pending: ['synchronising'],
  synchronising: ['accepted', 'rejected', 'conflicted', 'transmission_failed', 'outcome_uncertain'],
  transmission_failed: ['pending'],
  outcome_uncertain: ['synchronising', 'accepted', 'rejected', 'conflicted'],
  accepted: [],
  rejected: [],
  conflicted: [],
}

export function canTransition(from: OutboxState, to: OutboxState): boolean {
  return TRANSITIONS[from].includes(to)
}

export function assertTransition(operationId: string, from: OutboxState, to: OutboxState): void {
  if (!canTransition(from, to)) {
    throw new LocalStoreError('invalid_transition', `Operation ${operationId} cannot move from ${from} to ${to}`)
  }
}

export function isOpen(state: OutboxState): boolean {
  return state !== 'accepted'
}

export function deriveSyncState(operations: readonly Pick<OutboxOperation, 'state'>[]): SyncState {
  const states = operations.map((operation) => operation.state)
  if (states.some((state) => state === 'conflicted' || state === 'rejected')) return 'review'
  if (states.some((state) => state === 'synchronising')) return 'sending'
  if (states.some((state) => state === 'pending' || state === 'transmission_failed' || state === 'outcome_uncertain')) return 'local'
  return 'accepted'
}
