import { useMutation, useQueries, useQueryClient } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { ApiError, deleteDocument, getDocument, type TenderDocument, uploadDocument } from './api'
import { remember, remembered } from './storage'

export const isBusy = ({ status }: TenderDocument) => status === 'waiting' || status === 'reading'

/** The documents that were uploaded for a tender. Only this browser knows which ones. */
export function useDocuments(tender: string) {
  const key = `documents:${tender}`
  const client = useQueryClient()
  const [ids, setIds] = useState(() => (remembered(key) ?? '').split(' ').filter(Boolean))

  useEffect(() => {
    if (ids.length || remembered(key)) remember(key, ids.join(' '))
  }, [key, ids])
  const forget = (id: string) => setIds((now) => now.filter((one) => one !== id))

  const documents = useQueries({
    queries: ids.map((id) => ({
      queryKey: ['document', id],
      queryFn: async ({ signal }: { signal: AbortSignal }) => {
        try {
          return await getDocument(id, signal)
        } catch (error) {
          if (!(error instanceof ApiError && error.status === 404)) throw error
          forget(id)
          return null
        }
      },
      refetchInterval: ({ state }: { state: { data?: TenderDocument | null } }) =>
        state.data && isBusy(state.data) ? 1500 : (false as const),
    })),
    combine: (results) => results.flatMap(({ data }) => data ?? []),
  })

  const upload = useMutation({
    mutationFn: (file: File) => uploadDocument(tender, file),
    onSuccess: (document) => {
      client.setQueryData(['document', document.id], document)
      setIds((now) => [...now, document.id])
    },
  })

  const remove = (id: string) => {
    forget(id)
    deleteDocument(id).catch(() => {}) // It disappears by itself after some time.
  }

  return { documents, upload, remove }
}
