import {
  confirmUpload,
  deleteDocument as deleteDocumentRequest,
  getDocumentUrl,
  listDocumentRequests,
  listDocuments,
  presignUpload,
  uploadToSignedUrl,
  verifyDocument,
  type ApplicationDocument,
  type DocumentVerificationStatus,
  type UploadProgressHandler
} from '../../../api'
import type { DocumentsRepository } from '../../repositories/documents.repo'

export function createApiDocumentsAdapter(accessToken: string): DocumentsRepository {
  return {
    getDocuments: (applicationId: string) => listDocuments(accessToken, applicationId),
    async uploadDocument(
      applicationId: string,
      docType: string,
      file: File,
      status?: string,
      onProgress?: UploadProgressHandler,
      signal?: AbortSignal
    ): Promise<ApplicationDocument> {
      const presign = await presignUpload(accessToken, applicationId, docType, file.name, file.type)
      await uploadToSignedUrl(presign.uploadUrl, file, onProgress, signal)
      return confirmUpload(accessToken, applicationId, docType, presign.storagePath, status)
    },
    presignUpload: (applicationId: string, docType: string, fileName: string, contentType?: string) =>
      presignUpload(accessToken, applicationId, docType, fileName, contentType),
    confirmUpload: (applicationId: string, docType: string, storagePath: string, status?: string) =>
      confirmUpload(accessToken, applicationId, docType, storagePath, status),
    verifyDocument: (applicationId: string, documentId: string, status: DocumentVerificationStatus, note?: string) =>
      verifyDocument(accessToken, applicationId, documentId, status, note),
    deleteDocument: (applicationId: string, documentId: string) => deleteDocumentRequest(accessToken, applicationId, documentId),
    createSignedUrl: (applicationId: string, documentId: string) => getDocumentUrl(accessToken, applicationId, documentId),
    getDocumentRequests: (applicationId: string) => listDocumentRequests(accessToken, applicationId),
    async uploadForRequest(
      applicationId: string,
      requestId: string,
      docType: string,
      file: File,
      onProgress?: UploadProgressHandler
    ): Promise<ApplicationDocument> {
      const presign = await presignUpload(accessToken, applicationId, docType, file.name, file.type)
      await uploadToSignedUrl(presign.uploadUrl, file, onProgress)
      return confirmUpload(accessToken, applicationId, docType, presign.storagePath, 'Uploaded', requestId)
    }
  }
}
