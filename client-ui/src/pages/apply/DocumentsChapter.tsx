import { useState } from 'react'
import { getShortDocumentLabel } from '../../../../packages/domain/documents'
import { Button } from '../../../../packages/ui-kit/components/Button'
import { DocumentRow } from '../../../../packages/ui-kit/components/DocumentRow'
import { docFileName } from '../../components/shared/ApplicationReview'
import { useDraft } from '../../features/applications/ApplyLayout'
import { UploadSheet } from '../../features/applications/UploadSheet'
import { docState, isDocComplete } from '../../features/applications/requiredDocuments'
import { ApplyFrame, useApplyNav } from './ApplyFrame'

/** Screen 6 · Chapter 3: one row per required document. */
export function DocumentsChapter() {
  const draft = useDraft()
  const nav = useApplyNav()
  const [sheetFor, setSheetFor] = useState<string | null>(null)
  const { docSlots, documents, uploads } = draft

  const states = docSlots.map((slot) => docState(slot.type, documents, uploads))
  const done = states.filter(isDocComplete).length
  const sheetSlot = docSlots.find((s) => s.type === sheetFor)

  return (
    <ApplyFrame
      route="documents"
      heading="Your documents"
      sub={
        <>
          <strong>
            {done} of {docSlots.length}
          </strong>{' '}
          uploaded. You need all of them before you can submit. Each one saves as soon as it uploads.
        </>
      }
      footer={
        <Button size="lg" fullWidth iconRight="chevron-right" onClick={() => nav.go('review')}>
          Review my application
        </Button>
      }
    >
      <ul className="apply-docs">
        {docSlots.map((slot, i) => {
          const state = states[i]
          const files = documents.filter((d) => d.docType === slot.type)
          const active = uploads.filter((u) => u.docType === slot.type && !u.error)
          const failed = uploads.filter((u) => u.docType === slot.type && u.error)
          const live = files.filter((d) => d.status !== 'Rejected')
          const short = Boolean(slot.expectedCount && live.length > 0 && live.length < slot.expectedCount)
          const progress = active.length ? Math.round((active.reduce((sum, u) => sum + u.progress, 0) / active.length) * 100) : undefined

          const subline =
            state === 'uploading'
              ? `${progress ?? 0}%`
              : state === 'uploaded'
                ? short
                  ? `${live.length} of ${slot.expectedCount} files`
                  : live.map((d) => docFileName(d.storagePath)).join(', ')
                : state === 'rejected'
                  ? 'We need a new copy'
                  : slot.hint

          const note = failed.length ? (
            <>
              {failed[0].error}{' '}
              <button type="button" className="ui-link-button" onClick={() => draft.retryUpload(failed[0].id)}>
                Try again
              </button>
            </>
          ) : short ? (
            `We usually need ${slot.expectedCount}. Add more if you have them.`
          ) : null

          return (
            <DocumentRow
              key={slot.type}
              label={slot.label}
              shortLabel={getShortDocumentLabel(slot.type)}
              state={state}
              subline={subline}
              note={note}
              noteTone={failed.length ? 'error' : 'pending'}
              progress={progress}
              onAdd={() => setSheetFor(slot.type)}
              onReplace={() => setSheetFor(slot.type)}
              onCancel={() => active.forEach((u) => draft.cancelUpload(u.id))}
            />
          )
        })}
      </ul>

      {sheetSlot ? (
        <UploadSheet
          open
          onClose={() => setSheetFor(null)}
          label={sheetSlot.label}
          hint={sheetSlot.hint}
          multiple={sheetSlot.multiple}
          files={documents.filter((d) => d.docType === sheetSlot.type)}
          onUpload={(file) => {
            // One-file types: the new file replaces the old once it's stored,
            // so a failed upload never leaves the type with nothing.
            const previous = sheetSlot.multiple ? [] : documents.filter((d) => d.docType === sheetSlot.type)
            void draft.uploadDoc(sheetSlot.type, file).then((ok) => {
              if (ok) previous.forEach((doc) => void draft.removeDoc(doc))
            })
          }}
          onRemove={(doc) => void draft.removeDoc(doc)}
          onView={(doc) => void draft.viewDoc(doc)}
        />
      ) : null}
    </ApplyFrame>
  )
}
