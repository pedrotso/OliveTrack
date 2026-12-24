import { useMutation } from '@tanstack/react-query'
import { LOCAL_NETWORK_MODE, useSaveRecord } from '../../../data/hooks'
import type { EvidenceFile, ID } from '../../../mocks/types'

/** Stores the files picked in a form, then returns the ids to link to the record. */
export function useSaveEvidence() {
  const saveFile = useSaveRecord('files')
  return useMutation({
    networkMode: LOCAL_NETWORK_MODE,
    mutationFn: async ({ files, isNew }: { files: EvidenceFile[]; isNew: (id: ID) => boolean }) => {
      for (const file of files) if (isNew(file.id)) await saveFile.mutateAsync({ ...file, upload: 'pending' })
      return files.map((f) => f.id)
    },
  })
}
