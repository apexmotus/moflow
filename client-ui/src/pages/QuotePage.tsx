import { useNavigate } from 'react-router-dom'
import type { Session } from '@supabase/supabase-js'
import { PublicNav } from '../components/shared/PublicNav'
import { QuoteForm } from '../features/quote/QuoteForm'
import { useQuote } from '../features/quote/useQuote'
import { DOCUMENT_TYPES } from '../../../packages/domain/documents'
import { activeTenant } from '../../../packages/tenant-config'
import { Button } from '../../../packages/ui-kit/components/Button'
import { StickyFooter } from '../../../packages/ui-kit/components/StickyFooter'

const HOW_IT_WORKS = [
  'Get a quote',
  'Answer 3 questions',
  'Create your account',
  'Tell us about your business',
  'Add your documents',
  'Track your application',
]

type QuotePageProps = {
  session: Session | null
}

/** Screen 1 · Get a quote (`/`). Nothing is saved until the applicant signs up. */
export function QuotePage({ session }: QuotePageProps) {
  const navigate = useNavigate()
  const quote = useQuote()
  const selfCheck = activeTenant().features.eligibilitySelfCheck

  const next = session ? '/apply' : selfCheck ? '/check' : '/register'
  const ctaLabel = session ? 'Continue to your application' : 'Check if I qualify'

  return (
    <div className="public-page">
      <PublicNav session={session} />
      <main id="main" className="public-page__main">
        <div className="public-page__intro">
          <h1>How much funding does your business need?</h1>
          <p className="public-page__sub">Get an estimate in seconds. Nothing is saved until you choose to apply.</p>
        </div>

        <QuoteForm quote={quote} />

        <StickyFooter note={!session && selfCheck ? '3 questions · about a minute' : undefined}>
          <Button
            size="lg"
            fullWidth
            iconRight="chevron-right"
            disabled={!quote.validation.ok}
            onClick={() => navigate(next)}
          >
            {ctaLabel}
          </Button>
        </StickyFooter>

        <div className="public-page__below">
          <section>
            <h2>How it works</h2>
            <ol className="public-page__steps">
              {HOW_IT_WORKS.map((step) => (
                <li key={step}>{step}</li>
              ))}
            </ol>
          </section>
          <section>
            <h2>What you'll need</h2>
            {/* From the shared labels, not useDocumentRequirements(): that
                endpoint needs a session, and this page is public. Every
                current product requires all of these at submission. */}
            <ul className="public-page__docs">
              {Object.values(DOCUMENT_TYPES).map((doc) => (
                <li key={doc.label}>{doc.label}</li>
              ))}
            </ul>
          </section>
        </div>
      </main>
    </div>
  )
}
