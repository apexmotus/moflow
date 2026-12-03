import type { ApplicationDocument } from '../../lib/api'
import type { DocumentRequirement } from '../../../../packages/client-core/useLoanProduct'
import { DOCUMENT_TYPES } from '../../../../packages/domain/documents'
import {
  ALLOWED_DOCUMENT_EXTENSIONS,
  ALLOWED_DOCUMENT_MIME_TYPES,
  DOCUMENT_MAX_SIZE_BYTES,
  DOCUMENT_MAX_SIZE_LABEL,
} from '../../../../packages/domain/constraints'

/**
 * Which documents block submission, and how far along each one is
 * (client portal plan, phase 4 §4.6). Pure, for test-chapters.mjs.
 */

/** One in-flight (or just-failed) upload, driven by XHR progress. */
export type ActiveUpload = {
  id: string
  docType: string
  fileName: string
  /** Bytes, for the "of 2.4 MB" caption. */
  size: number
  /** 0..1. uploadToSignedUrl holds it at 0.99 until the PUT response lands. */
  progress: number
  /** Set once the request fails; the row stays so the message is readable. */
  error?: string
}

/** The upload fields docState reads. ActiveUpload satisfies it. */
export type UploadLike = { docType: string; error?: string }

/** Strip the "<uuid>-" prefix storage adds, to show the original filename. */
export function docFileName(storagePath: string): string {
  const last = storagePath.split('/').pop() ?? storagePath
  return last.replace(/^[0-9a-fA-F-]{36}-/, '')
}

/** Only rows needed before submit; later-status rows are the hub's (phase 5). */
export function requiredForSubmission(reqs: DocumentRequirement[]): DocumentRequirement[] {
  return reqs.filter((r) => r.requiredAtStatus === 'Submitted' && r.isRequired)
}

const DOCUMENT_ORDER = Object.keys(DOCUMENT_TYPES)

/** DOCUMENT_TYPES order, unknown types last (the API sorts alphabetically). */
export function sortByDocumentOrder<T extends { docType: string }>(rows: T[]): T[] {
  const rank = (t: string) => {
    const i = DOCUMENT_ORDER.indexOf(t)
    return i === -1 ? DOCUMENT_ORDER.length : i
  }
  return [...rows].sort((a, b) => rank(a.docType) - rank(b.docType))
}

export type DocState = 'missing' | 'uploading' | 'uploaded' | 'rejected'

/**
 * uploading: an upload for this type is in flight (a failed one isn't).
 * uploaded:  at least one file of this type that isn't Rejected (README §4, B1).
 * rejected:  files exist and every one is Rejected.
 * missing:   no files.
 */
export function docState(docType: string, docs: ApplicationDocument[], uploads: UploadLike[]): DocState {
  if (uploads.some((u) => u.docType === docType && !u.error)) return 'uploading'
  const mine = docs.filter((d) => d.docType === docType)
  if (mine.length === 0) return 'missing'
  return mine.some((d) => d.status !== 'Rejected') ? 'uploaded' : 'rejected'
}

export function isDocComplete(state: DocState): boolean {
  return state === 'uploaded'
}

/** Required types not yet complete, by the stricter B1 rule. */
export function incompleteDocTypes(requiredTypes: string[], docs: ApplicationDocument[]): string[] {
  return requiredTypes.filter((t) => !isDocComplete(docState(t, docs, [])))
}

/**
 * Why a file can't be uploaded, or null when it can. Checked in the browser
 * before the upload starts, so the applicant gets a message that names the file
 * rather than a storage rejection.
 */
export function checkFile(file: { name: string; size: number; type?: string }, fileType?: string): string | null {
  const name = file.name
  const dot = name.lastIndexOf('.')
  const ext = dot === -1 ? '' : name.slice(dot).toLowerCase()
  const extOk = (ALLOWED_DOCUMENT_EXTENSIONS as readonly string[]).includes(ext)
  // Some browsers report no MIME type for .doc; only an explicit wrong one counts.
  const mimeOk = !file.type || (ALLOWED_DOCUMENT_MIME_TYPES as readonly string[]).includes(file.type)
  if (!extOk || !mimeOk) return `${name} isn't a PDF or Word document.`
  // A document request can ask for one type ('pdf'); 'any' means the full list.
  if (fileType && fileType !== 'any' && ext !== `.${fileType.toLowerCase()}`) {
    return `${name} isn't a ${fileType.toUpperCase()} file. This request needs a ${fileType.toUpperCase()}.`
  }
  if (file.size > DOCUMENT_MAX_SIZE_BYTES) {
    const mb = (file.size / (1024 * 1024)).toFixed(1)
    return `${name} is ${mb} MB. The limit is ${DOCUMENT_MAX_SIZE_LABEL}.`
  }
  return null
}
