import { useMemo, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import type { Session } from '@supabase/supabase-js'
import { createDocumentsUseCases } from '../../logic/usecases/documents'
import { useToast } from '../../components/shared/ToastProvider'
import type { ActiveUpload } from '../../components/shared/UploadProgressRow'
import { getDocumentLabel } from '../../../../packages/domain/documents'

/**
 * Uploads onto an existing application from the hub or the Documents page.
 * An upload answering a request passes its id, which marks the request
 * Fulfilled on confirm.
 */
export function useAppUploads(session: Session, appId: string | undefined) {
  const toast = useToast()
  const queryClient = useQueryClient()
  const docs = useMemo(() => createDocumentsUseCases(session.access_token), [session.access_token])
  const [uploads, setUploads] = useState<(ActiveUpload & { file: File; requestId?: string })[]>([])

  async function upload(docType: string, file: File, opts: { requestId?: string; label?: string } = {}): Promise<boolean> {
    if (!appId) return false
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
    const progress = (fraction: number) => setUploads((prev) => prev.map((u) => (u.id === id ? { ...u, progress: fraction } : u)))
    setUploads((prev) => [...prev, { id, docType, fileName: file.name, size: file.size, progress: 0, file, requestId: opts.requestId }])
    try {
      if (opts.requestId) await docs.uploadForRequest(appId, opts.requestId, docType, file, progress)
      else await docs.uploadDocumentFlow(appId, docType, file, 'Uploaded', progress)
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['draft-documents', appId] }),
        queryClient.invalidateQueries({ queryKey: ['app-requests', appId] }),
      ])
      setUploads((prev) => prev.filter((u) => u.id !== id))
      toast.push(`${opts.label ?? getDocumentLabel(docType)} uploaded.`, 'success')
      return true
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Upload failed.'
      setUploads((prev) => prev.map((u) => (u.id === id ? { ...u, error: message } : u)))
      toast.push(message, 'error')
      return false
    }
  }

  function dismiss(id: string) {
    setUploads((prev) => prev.filter((u) => u.id !== id))
  }

  function retry(id: string) {
    const u = uploads.find((x) => x.id === id)
    dismiss(id)
    if (u) void upload(u.docType, u.file, { requestId: u.requestId })
  }

  return { uploads, upload, dismiss, retry }
}
