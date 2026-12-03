import { useEffect, useRef, useState } from 'react'
import type { Session } from '@supabase/supabase-js'
import { useQueryClient } from '@tanstack/react-query'
import type { MeResponse } from '../lib/api'
import { useToast } from '../components/shared/ToastProvider'
import { AccountButton, ClientBell, notificationsEnabled } from '../app/layout/HeaderActions'
import { useNotifications } from '../../../packages/client-core/useNotifications'
import { Button } from '../../../packages/ui-kit/components/Button'
import { CardSkeleton } from '../../../packages/ui-kit/components/Skeletons'
import { Logo } from '../../../packages/ui-kit/components/Logo'
import { useMediaQuery } from '../../../packages/ui-kit/hooks/useMediaQuery'
import { UploadSheet } from '../features/applications/UploadSheet'
import { AppSwitcher } from '../features/hub/AppSwitcher'
import { CardError } from '../features/hub/CardState'
import { LatestActivity } from '../features/hub/LatestActivity'
import { LoanSummaryCard } from '../features/hub/LoanSummaryCard'
import { NeedsCard } from '../features/hub/NeedsCard'
import { OutcomeCard } from '../features/hub/OutcomeCard'
import { ProgressCard } from '../features/hub/ProgressCard'
import { QuoteSummary } from '../features/hub/QuoteSummary'
import { ReplySheet } from '../features/hub/ReplySheet'
import { buildHub, type NeedItem } from '../features/hub/hubModel'
import { useAppUploads } from '../features/hub/useAppUploads'
import { useHubData } from '../features/hub/useHubData'

type HomePageProps = {
  session: Session
  me: MeResponse
}

type Replace = Extract<NeedItem, { action: 'replace' }>
type Reply = Extract<NeedItem, { action: 'reply' }>

/** Screen 8 · My funding: where the application is, and what we need. */
export function HomePage({ session, me }: HomePageProps) {
  const toast = useToast()
  const queryClient = useQueryClient()
  const data = useHubData(session)
  const { selected } = data
  const id = selected?.id
  const uploads = useAppUploads(session, id)
  const [replacing, setReplacing] = useState<Replace | null>(null)
  const [replying, setReplying] = useState<Reply | null>(null)
  // Replies sent this visit, until the status moves (README B6).
  const [sent, setSent] = useState<{ appId: string; status: string; answers: string[] } | null>(null)

  // A new notification about this application means something changed.
  const { notifications } = useNotifications(session.access_token, session.user.id, { enabled: notificationsEnabled() })
  const seen = useRef<Set<string> | null>(null)
  useEffect(() => {
    const ids = new Set(notifications.map((n) => n.id))
    const fresh = seen.current ? notifications.filter((n) => !seen.current!.has(n.id)) : []
    seen.current = ids
    if (!id || !fresh.some((n) => n.payload?.includes(id))) return
    for (const key of ['app', 'app-history', 'app-requests', 'app-tasks', 'draft-documents']) {
      void queryClient.invalidateQueries({ queryKey: [key, id] })
    }
    void queryClient.invalidateQueries({ queryKey: ['home-applications'] })
  }, [notifications, id, queryClient])

  // The hub header is phone-only; from 768px the sidebar has the bell.
  const desktop = useMediaQuery('(min-width: 768px)')
  const firstName = me.fullName?.trim().split(/\s+/)[0] ?? ''
  const hub = buildHub({
    app: selected,
    detail: data.detail.data,
    history: data.history.data,
    requests: data.requests.data,
    tasks: data.tasks.data,
    docs: data.docs.data,
    required: data.reqs.data,
    product: data.product.data,
    userId: session.user.id,
    now: new Date(),
  })
  const sentAnswers = sent && selected && sent.appId === selected.id && sent.status === selected.status ? sent.answers : []

  const header = desktop ? null : (
    <header className="hub-header">
      <Logo />
      <div className="hub-header__actions">
        <ClientBell session={session} />
        <AccountButton session={session} me={me} />
      </div>
    </header>
  )

  if (data.apps.isLoading) {
    return (
      <div className="hub">
        {header}
        <CardSkeleton />
      </div>
    )
  }
  if (data.apps.isError) {
    return (
      <div className="hub">
        {header}
        <CardError message="We couldn't load your applications." onRetry={() => void data.apps.refetch()} />
      </div>
    )
  }

  let main: React.ReactNode
  if (!selected) {
    main = (
      <section className="hub-card hub-empty">
        <h2 className="hub-card__title">No applications yet</h2>
        <p>Get an estimate in seconds.</p>
        <Button as="link" to="/" size="lg">
          Get a quote
        </Button>
      </section>
    )
  } else if (hub.variant === 'rejected') {
    main = <OutcomeCard reason={hub.rejectionReason} />
  } else if (hub.variant === 'loan' && data.detail.data?.loanId) {
    main = <LoanSummaryCard loanId={data.detail.data.loanId} loan={data.loan} />
  } else {
    main = <ProgressCard app={selected} hub={hub} historyFailed={data.history.isError} onRetryHistory={() => void data.history.refetch()} />
  }

  const needsFailed = data.requests.isError || data.tasks.isError || data.docs.isError
  const needs = needsFailed ? (
    <CardError
      message="We couldn't check what we need from you."
      onRetry={() => {
        void data.requests.refetch()
        void data.tasks.refetch()
        void data.docs.refetch()
      }}
    />
  ) : (
    <NeedsCard
      needs={hub.needs}
      draft={hub.variant === 'draft'}
      sent={sentAnswers}
      uploading={new Set(uploads.uploads.filter((u) => !u.error).map((u) => u.docType))}
      onReplace={setReplacing}
      onReply={setReplying}
    />
  )

  const showQuote = selected && hub.variant !== 'loan' && hub.variant !== 'rejected'

  return (
    <div className="hub">
      {header}
      <div className="hub__grid">
        <div className="hub__main">
          <div className="hub__intro">
            <p className="hub__hello">{firstName ? `Hi ${firstName}` : 'Hi'}</p>
            <h1>{hub.heading}</h1>
          </div>
          <AppSwitcher apps={data.sorted} selectedId={id} onSelect={data.select} />
          {main}
          {needs}
        </div>
        <aside className="hub__side" aria-label="Details">
          {showQuote ? <QuoteSummary amount={selected.requestedAmount} term={selected.termMonths} pricing={data.pricing.data} /> : null}
          <LatestActivity rows={hub.latest} />
        </aside>
      </div>

      {replacing ? (
        <UploadSheet
          open
          onClose={() => setReplacing(null)}
          label={replacing.title}
          hint={replacing.note ?? undefined}
          multiple={false}
          fileType={replacing.kind === 'request' ? replacing.fileType : undefined}
          files={(data.docs.data ?? []).filter((d) => d.docType === replacing.docType)}
          onView={(doc) => void data.viewDoc(doc.applicationId, doc.id).then((url) => window.open(url, '_blank', 'noopener'))}
          onUpload={(file) =>
            void uploads.upload(replacing.docType, file, {
              requestId: replacing.kind === 'request' ? replacing.requestId : undefined,
              label: replacing.title,
            })
          }
        />
      ) : null}

      {replying && selected ? (
        <ReplySheet
          question={replying.note}
          onClose={() => setReplying(null)}
          onSend={async (answer) => {
            await data.completeTask(replying.taskId, answer)
            setReplying(null)
            toast.push("Sent. We'll update you here.", 'success')
            setSent((prev) => ({
              appId: selected.id,
              status: selected.status,
              answers: [...(prev && prev.appId === selected.id && prev.status === selected.status ? prev.answers : []), answer],
            }))
            void queryClient.invalidateQueries({ queryKey: ['app-tasks', selected.id] })
            void queryClient.invalidateQueries({ queryKey: ['app', selected.id] })
          }}
        />
      ) : null}
    </div>
  )
}
