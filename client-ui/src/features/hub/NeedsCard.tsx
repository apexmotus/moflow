import { Button } from '../../../../packages/ui-kit/components/Button'
import { Icon } from '../../../../packages/ui-kit/components/Icon'
import { RequestCard } from '../../../../packages/ui-kit/components/RequestCard'
import { StatusPill } from '../../../../packages/ui-kit/components/StatusPill'
import type { NeedItem } from './hubModel'

type NeedsCardProps = {
  needs: NeedItem[]
  draft: boolean
  /** Replies sent this visit, shown until the status moves (README B6). */
  sent: string[]
  uploading: Set<string>
  onReplace: (item: Extract<NeedItem, { action: 'replace' }>) => void
  onReply: (item: Extract<NeedItem, { action: 'reply' }>) => void
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`

/** "What we need from you" (spec Screen 8). Hidden when there's nothing. */
export function NeedsCard({ needs, draft, sent, uploading, onReplace, onReply }: NeedsCardProps) {
  if (!needs.length && !sent.length) return null
  const count = needs.filter((n) => n.action !== 'none').length
  return (
    <section className="hub-card hub-needs" aria-labelledby="hub-needs">
      <div className="hub-card__head">
        <h2 id="hub-needs" className="hub-card__title">
          What we need from you
        </h2>
        {count ? <StatusPill tone="pending">{draft ? `${count} to do` : plural(count, 'request')}</StatusPill> : null}
      </div>
      <ul className="hub-needs__list">
        {needs.map((item) => (
          <RequestCard
            key={item.id}
            title={item.title}
            note={'note' in item ? item.note : undefined}
            action={
              item.action === 'replace' ? (
                <Button variant="secondary" loading={uploading.has(item.docType)} onClick={() => onReplace(item)}>
                  {item.kind === 'request' ? 'Upload' : 'Replace'}
                  <span className="ui-visually-hidden"> {item.title}</span>
                </Button>
              ) : item.action === 'reply' ? (
                <Button variant="secondary" onClick={() => onReply(item)}>
                  Reply
                </Button>
              ) : item.action === 'add' || item.action === 'continue' ? (
                <Button as="link" to={item.to} variant="secondary">
                  {item.action === 'add' ? 'Add' : 'Continue'}
                  <span className="ui-visually-hidden"> {item.title}</span>
                </Button>
              ) : null
            }
          />
        ))}
        {sent.map((answer, i) => (
          <li key={`sent-${i}`} className="hub-needs__sent" role="status">
            <Icon name="check-circle" /> Sent: {answer.length > 60 ? `${answer.slice(0, 60)}…` : answer} We'll update you here.
          </li>
        ))}
      </ul>
      {draft ? null : <p className="hub-needs__foot">Requests from the credit team show up here.</p>}
    </section>
  )
}
