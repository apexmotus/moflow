import { useState } from 'react'
import { BottomSheet } from '../../../../packages/ui-kit/components/BottomSheet'
import { Button } from '../../../../packages/ui-kit/components/Button'
import { TextArea } from '../../../../packages/ui-kit/components/TextArea'

type ReplySheetProps = {
  question: string
  onClose: () => void
  /** Resolves on success; a rejection keeps the sheet open with the answer. */
  onSend: (answer: string) => Promise<void>
}

/** Answer the credit team's question (phase 5 §4.6). Mounted only while open. */
export function ReplySheet({ question, onClose, onSend }: ReplySheetProps) {
  const [answer, setAnswer] = useState('')
  const [sending, setSending] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function send() {
    if (!answer.trim()) {
      setError('Type your answer first.')
      return
    }
    setSending(true)
    setError(null)
    try {
      await onSend(answer.trim())
    } catch (err) {
      setError(err instanceof Error ? err.message : "We couldn't send that. Try again.")
      setSending(false)
    }
  }

  return (
    <BottomSheet
      open
      onClose={() => (sending ? undefined : onClose())}
      title="Reply to the credit team"
      footer={
        <Button size="lg" fullWidth loading={sending} onClick={() => void send()}>
          Send
        </Button>
      }
    >
      <div className="hub-reply">
        <p className="hub-reply__question">{question}</p>
        <TextArea
          field="replyAnswer"
          label="Your answer"
          required
          rows={5}
          value={answer}
          error={error ?? undefined}
          onChange={(e) => setAnswer(e.target.value)}
        />
      </div>
    </BottomSheet>
  )
}
