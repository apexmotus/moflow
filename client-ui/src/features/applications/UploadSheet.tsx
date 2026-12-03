import { useRef, useState, type DragEvent } from 'react'
import type { ApplicationDocument } from '../../lib/api'
import { DOCUMENT_ACCEPT_ATTRIBUTE, DOCUMENT_MAX_SIZE_LABEL } from '../../../../packages/domain/constraints'
import { BottomSheet } from '../../../../packages/ui-kit/components/BottomSheet'
import { Button } from '../../../../packages/ui-kit/components/Button'
import { Icon } from '../../../../packages/ui-kit/components/Icon'
import { useMediaQuery } from '../../../../packages/ui-kit/hooks/useMediaQuery'
import { docFileName } from '../../components/shared/ApplicationReview'
import { checkFile } from './requiredDocuments'

type UploadSheetProps = {
  open: boolean
  onClose: () => void
  label: string
  hint?: string
  multiple: boolean
  /** Files already on the draft for this type, with remove and view. */
  files: ApplicationDocument[]
  onUpload: (file: File) => void
  /** Only while Draft: a submitted application's files can't be removed. */
  onRemove?: (doc: ApplicationDocument) => void
  onView: (doc: ApplicationDocument) => void
  /** A request's file type ('pdf'), or 'any'. */
  fileType?: string
}

/**
 * Add or replace one document type (spec Screen 6). Files are checked here
 * before upload, so a refusal names the file; valid ones upload even when
 * others in the same pick are refused.
 */
export function UploadSheet({ open, onClose, label, hint, multiple, files, onUpload, onRemove, onView, fileType }: UploadSheetProps) {
  const only = fileType && fileType !== 'any' ? fileType : null
  const inputRef = useRef<HTMLInputElement>(null)
  const desktop = useMediaQuery('(min-width: 768px)')
  const [problems, setProblems] = useState<string[]>([])
  const [dragging, setDragging] = useState(false)

  function close() {
    setProblems([])
    onClose()
  }

  function take(list: FileList | File[] | null) {
    const picked = Array.from(list ?? [])
    if (!picked.length) return
    const refused: string[] = []
    for (const file of multiple ? picked : picked.slice(0, 1)) {
      const problem = checkFile(file, fileType)
      if (problem) refused.push(problem)
      else onUpload(file)
    }
    setProblems(refused)
    // Progress shows on the row; stay open only to show what was refused.
    if (!refused.length) close()
  }

  function onDrop(e: DragEvent) {
    e.preventDefault()
    setDragging(false)
    take(e.dataTransfer.files)
  }

  return (
    <BottomSheet open={open} onClose={close} title={label}>
      <div className="upload-sheet">
        {hint ? <p className="upload-sheet__hint">{hint}</p> : null}

        {files.length ? (
          <ul className="upload-sheet__files">
            {files.map((doc) => (
              <li key={doc.id}>
                <Icon name={doc.status === 'Rejected' ? 'x-circle' : 'file'} />
                <span className="upload-sheet__name">{docFileName(doc.storagePath)}</span>
                {doc.status === 'Rejected' ? <span className="upload-sheet__flag">Needs a new copy</span> : null}
                <Button variant="text" onClick={() => onView(doc)}>
                  View
                </Button>
                {onRemove ? (
                  <Button variant="danger-text" onClick={() => onRemove(doc)}>
                    Remove<span className="ui-visually-hidden"> {docFileName(doc.storagePath)}</span>
                  </Button>
                ) : null}
              </li>
            ))}
          </ul>
        ) : null}

        <input
          ref={inputRef}
          type="file"
          hidden
          accept={only ? `.${only}` : DOCUMENT_ACCEPT_ATTRIBUTE}
          multiple={multiple}
          onChange={(e) => {
            take(e.target.files)
            e.target.value = ''
          }}
        />
        {desktop ? (
          <div
            className={dragging ? 'upload-sheet__drop is-dragging' : 'upload-sheet__drop'}
            onDragOver={(e) => {
              e.preventDefault()
              setDragging(true)
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={onDrop}
          >
            <Icon name="upload" />
            <p>Drag {multiple ? 'files' : 'a file'} here, or</p>
            <Button variant="secondary" onClick={() => inputRef.current?.click()}>
              Choose {multiple ? 'files' : 'a file'}
            </Button>
          </div>
        ) : (
          <Button size="lg" fullWidth iconLeft="upload" onClick={() => inputRef.current?.click()}>
            Choose {multiple ? 'files' : 'a file'}
          </Button>
        )}
        <p className="upload-sheet__rule">
          {only ? `${only.toUpperCase()} only` : 'PDF or Word document'}, up to {DOCUMENT_MAX_SIZE_LABEL}
        </p>

        {problems.length ? (
          <ul className="upload-sheet__problems" role="alert">
            {problems.map((p) => (
              <li key={p}>
                <Icon name="alert" /> {p}
              </li>
            ))}
          </ul>
        ) : null}
      </div>
    </BottomSheet>
  )
}
