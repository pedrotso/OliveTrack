import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { EntityKind, EntityMap, ID } from '../mocks/types'
import { getRepository } from './repository'
import { queryKeys } from './queryKeys'
import { useSession } from './session'

export const LOCAL_NETWORK_MODE = 'always'

export function useList<K extends EntityKind>(kind: K) {
  const { workspace } = useSession()
  return useQuery({
    networkMode: LOCAL_NETWORK_MODE,
    queryKey: queryKeys.list(workspace.id, kind),
    queryFn: () => getRepository().list(workspace.id, kind),
  })
}

export function useRecord<K extends EntityKind>(kind: K, id: ID | undefined) {
  const { workspace } = useSession()
  return useQuery({
    networkMode: LOCAL_NETWORK_MODE,
    queryKey: queryKeys.record(workspace.id, kind, id ?? ''),
    queryFn: async () => (await getRepository().get(workspace.id, kind, id!)) ?? null,
    enabled: Boolean(id),
  })
}

export function useSaveRecord<K extends EntityKind>(kind: K) {
  const { workspace } = useSession()
  const client = useQueryClient()
  return useMutation({
    networkMode: LOCAL_NETWORK_MODE,
    mutationFn: (record: EntityMap[K]) => getRepository().save(workspace.id, kind, record),
    onSuccess: () => client.invalidateQueries({ queryKey: queryKeys.list(workspace.id, kind) }),
  })
}

export function useRemoveRecord<K extends EntityKind>(kind: K) {
  const { workspace } = useSession()
  const client = useQueryClient()
  return useMutation({
    networkMode: LOCAL_NETWORK_MODE,
    mutationFn: (id: ID) => getRepository().remove(workspace.id, kind, id),
    onSuccess: () => client.invalidateQueries({ queryKey: queryKeys.list(workspace.id, kind) }),
  })
}
