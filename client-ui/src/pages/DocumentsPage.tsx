import { useState } from 'react'
import type { Session } from '@supabase/supabase-js'
import type { ApplicationDocument, MeResponse } from '../lib/api'
import { formatDate } from '../lib/format'
import { docFileName } from '../components/shared/ApplicationReview'
import { getDocumentHint, getDocumentLabel, getShortDocumentLabel } from '../../../packages/domain/documents'
import { Button } from '../../../packages/ui-kit/components/Button'
import { DocumentRow } from '../../../packages/ui-kit/components/DocumentRow'
import { Icon } from '../../../packages/ui-kit/components/Icon'
import { CardSkeleton } from '../../../packages/ui-kit/components/Skeletons'
import { UploadSheet } from '../features/applications/UploadSheet'
import { docState, sortByDocumentOrder } from '../features/applications/requiredDocuments'
import { AppSwitcher } from '../features/hub/AppSwitcher'
import { CardError } from '../features/hub/CardState'
import { useAppUploads } from '../features/hub/useAppUploads'
import { useHubData } from '../features/hub/useHubData'

type DocumentsPageProps = {
  session: Session
  me: MeResponse
}

/** One row: a required type, or a request for something else. */
type Row = {
  key: string
  docType: string
  label: string
  shortLabel: string
  hint: string
  requestId?: string
  details?: string | null
  fileType?: string
  multiple: boolean
}

/** Documents (spec, Documents page): what needs attention, then what we have. */
export function DocumentsPage({ session }: DocumentsPageProps) {
  const data = useHubData(session)
  const { selected } = data
  const uploads = useAppUploads(session, selected?.id)
  const [sheet, setSheet] = useState<Row | null>(null)

  async function view(doc: ApplicationDocument) {
    const url = await data.viewDoc(doc.applicationId, doc.id)
    window.open(url, '_blank', 'noopener')
  }

  const intro = (
    <div className="docs-page__intro">
      <h1>Documents</h1>
    </div>
  )

  if (data.apps.isLoading) return <div className="docs-page">{intro}<CardSkeleton /></div>
  if (data.apps.isError) {
    return (
      <div className="docs-page">
        {intro}
        <CardError message="We couldn't load your applications." onRetry={() => void data.apps.refetch()} />
      </div>
    )
  }
  if (!selected) {
    return (
      <div className="docs-page">
        {intro}
        <section className="hub-card hub-empty">
          <p>Your documents will appear here once you start an application.</p>
          <Button as="link" to="/" size="lg">
            Get a quote
          </Button>
        </section>
      </div>
    )
  }

  const draft = selected.status === 'Draft'
  const docs = data.docs.data ?? []
  const pending = (data.requests.data ?? []).filter((r) => r.status === 'Pending')
  const required = sortByDocumentOrder(
    [...new Map((data.reqs.data ?? []).filter((r) => r.isRequired).map((r) => [r.docType, r])).values()],
  )

  const rows: Row[] = [
    ...required.map((r) => {
      const request = pending.find((p) => p.docType === r.docType)
      return {
        key: r.docType,
        docType: r.docType,
        label: request?.customName ?? getDocumentLabel(r.docType),
        shortLabel: request?.customName ?? getShortDocumentLabel(r.docType),
        hint: getDocumentHint(r.docType) ?? '',
        requestId: request?.id,
        details: request?.details,
        fileType: request?.fileType,
        multiple: r.allowsMultiple,
      }
    }),
    // Requests for anything outside the requirements ('Other', or a new type).
    ...pending
      .filter((p) => !required.some((r) => r.docType === p.docType))
      .map((p) => ({
        key: `request-${p.id}`,
        docType: p.docType,
        label: p.customName ?? getDocumentLabel(p.docType),
        shortLabel: p.customName ?? getShortDocumentLabel(p.docType),
        hint: '',
        requestId: p.id,
        details: p.details,
        fileType: p.fileType,
        multiple: false,
      })),
  ]

  const stateOf = (row: Row) => docState(row.docType, docs, uploads.uploads)
  const attention = rows.filter((row) => {
    const s = stateOf(row)
    return row.requestId || s === 'rejected' || s === 'uploading' || (draft && s === 'missing')
  })
  const received = rows.filter((row) => !attention.includes(row) && stateOf(row) === 'uploaded')

  return (
    <div className="docs-page">
      {intro}
      <AppSwitcher apps={data.sorted} selectedId={selected.id} onSelect={data.select} />

      {data.docs.isLoading || data.reqs.isLoading ? (
        <CardSkeleton />
      ) : data.docs.isError || data.requests.isError ? (
        <CardError
          message="We couldn't load your documents."
          onRetry={() => {
            void data.docs.refetch()
            void data.requests.refetch()
          }}
        />
      ) : (
        <>
          <section aria-labelledby="docs-attention">
            <h2 id="docs-attention" className="docs-page__group">
              Needs your attention
            </h2>
            {attention.length ? (
              <ul className="apply-docs">
                {attention.map((row) => {
                  const s = stateOf(row)
                  const failed = uploads.uploads.find((u) => u.docType === row.docType && u.error)
                  const active = uploads.uploads.filter((u) => u.docType === row.docType && !u.error)
                  const progress = active.length ? Math.round(active[0].progress * 100) : undefined
                  // A request is outstanding even when an older file exists.
                  const state = row.requestId && s === 'uploaded' ? 'missing' : s
                  return (
                    <DocumentRow
                      key={row.key}
                      label={row.label}
                      shortLabel={row.shortLabel}
                      state={state}
                      subline={
                        state === 'uploading'
                          ? `${progress ?? 0}%`
                          : row.details
                            ? row.details
                            : state === 'rejected'
                              ? 'We need a new copy'
                              : row.requestId
                                ? 'Requested by the credit team'
                                : row.hint
                      }
                      note={
                        failed ? (
                          <>
                            {failed.error}{' '}
                            <button type="button" className="ui-link-button" onClick={() => uploads.retry(failed.id)}>
                              Try again
                            </button>
                          </>
                        ) : null
                      }
                      noteTone="error"
                      progress={progress}
                      onAdd={() => setSheet(row)}
                      onReplace={() => setSheet(row)}
                    />
                  )
                })}
              </ul>
            ) : (
              <p className="docs-page__none">
                <Icon name="check-circle" /> Nothing needs your attention.
              </p>
            )}
          </section>

          <section aria-labelledby="docs-received">
            <h2 id="docs-received" className="docs-page__group">
              Received
            </h2>
            {received.length ? (
              <ul className="docs-received">
                {received.map((row) => (
                  <li key={row.key}>
                    <p className="docs-received__label">
                      {row.shortLabel !== row.label ? (
                        <>
                          <span className="ui-doc-row__label-short">{row.shortLabel}</span>
                          <span className="ui-doc-row__label-full">{row.label}</span>
                        </>
                      ) : (
                        row.label
                      )}
                    </p>
                    <ul>
                      {docs
                        .filter((d) => d.docType === row.docType && d.status !== 'Rejected')
                        .map((d) => (
                          <li key={d.id}>
                            <span className="docs-received__file">
                              {docFileName(d.storagePath)}
                              <span className="docs-received__date"> · {formatDate(d.uploadedAt)}</span>
                            </span>
                            <Button variant="text" onClick={() => void view(d)}>
                              View<span className="ui-visually-hidden"> {docFileName(d.storagePath)}</span>
                            </Button>
                          </li>
                        ))}
                    </ul>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="docs-page__none">Nothing received yet.</p>
            )}
          </section>
        </>
      )}

      {sheet ? (
        <UploadSheet
          open
          onClose={() => setSheet(null)}
          label={sheet.label}
          hint={sheet.details ?? sheet.hint}
          multiple={sheet.multiple}
          fileType={sheet.fileType}
          files={docs.filter((d) => d.docType === sheet.docType)}
          onView={(doc) => void view(doc)}
          onUpload={(file) => void uploads.upload(sheet.docType, file, { requestId: sheet.requestId, label: sheet.label })}
        />
      ) : null}
    </div>
  )
}
