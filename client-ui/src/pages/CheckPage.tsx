import { useState } from 'react'
import { Link, Navigate, useNavigate } from 'react-router-dom'
import type { Session } from '@supabase/supabase-js'
import { useCalculator } from '../contexts/CalculatorContext'
import { EligibilityChecklist } from '../features/eligibility/EligibilityChecklist'
import { ELIGIBILITY_KEYS, allAnswered, allYes, groupDigits } from '../features/quote/quoteRules'
import { activeTenant } from '../../../packages/tenant-config'
import { Button } from '../../../packages/ui-kit/components/Button'
import { BottomSheet } from '../../../packages/ui-kit/components/BottomSheet'
import { Icon } from '../../../packages/ui-kit/components/Icon'
import { StickyFooter } from '../../../packages/ui-kit/components/StickyFooter'
import { YesNo } from '../../../packages/ui-kit/components/YesNo'

type CheckPageProps = {
  session: Session | null
}

/** Screen 2 · Three quick questions (`/check`), with the result inline. */
export function CheckPage({ session }: CheckPageProps) {
  const navigate = useNavigate()
  const tenant = activeTenant()
  const { amount, term, eligibility, setEligibility } = useCalculator()
  const [criteriaOpen, setCriteriaOpen] = useState(false)

  if (!tenant.features.eligibilitySelfCheck) return <Navigate to="/register" replace />
  // Opened directly with no quote: start at the beginning.
  if (!(amount > 0)) return <Navigate to="/" replace />

  const criteria = tenant.eligibility
  const hasQuestions = ELIGIBILITY_KEYS.every((k) => criteria[k].question)
  const qualifies = allYes(eligibility)
  // The checklist answers every section on the first tick, so "can't help"
  // would show straight away; there, only the success panel appears.
  const showResult = hasQuestions ? allAnswered(eligibility) : qualifies

  return (
    <div className="public-page">
      <header className="flow-header">
        <Link to="/" className="ui-icon-button" aria-label="Back to your quote">
          <Icon name="chevron-left" />
        </Link>
        <span className="flow-header__pill">
          Quote: <strong className="ui-money">R {groupDigits(amount)} · {term} months</strong>
        </span>
      </header>

      <main id="main" className="public-page__main">
        <div className="public-page__intro">
          <h1>{hasQuestions ? 'Three quick questions' : 'Check you qualify'}</h1>
          <p className="public-page__sub">
            {hasQuestions
              ? "These are must-haves for this fund. Answer honestly, and we'll tell you straight away."
              : 'These are must-haves for this fund. Tick each one that applies to your business.'}
          </p>
        </div>

        {hasQuestions ? (
          <div className="check-questions">
            {ELIGIBILITY_KEYS.map((key) => {
              const section = criteria[key]
              return (
                <fieldset key={key} className="ui-question-card" aria-describedby={`${key}-help`}>
                  <legend>
                    <span className="ui-eyebrow">{section.label}</span>
                    <span id={`${key}-q`} className="ui-question">
                      {section.question}
                    </span>
                  </legend>
                  {section.help ? (
                    <p id={`${key}-help`} className="ui-help">
                      {section.help}
                    </p>
                  ) : null}
                  <YesNo
                    name={key}
                    labelledBy={`${key}-q`}
                    value={eligibility[key]}
                    onChange={(v) => setEligibility({ ...eligibility, [key]: v })}
                  />
                </fieldset>
              )
            })}
            <Button variant="text" className="check-criteria-link" onClick={() => setCriteriaOpen(true)}>
              See the full criteria
            </Button>
          </div>
        ) : (
          <EligibilityChecklist criteria={criteria} value={eligibility} onChange={setEligibility} />
        )}

        <div aria-live="polite">
          {showResult ? (
            qualifies ? (
              <div className="result-panel result-panel--verified">
                <Icon name="check-circle" />
                <div>
                  <p className="result-panel__title">You're likely to qualify</p>
                  <p>Save your quote to start the application. It saves as you go, so you can stop and come back any time.</p>
                </div>
              </div>
            ) : (
              <div className="result-panel result-panel--pending">
                <Icon name="info" />
                <div>
                  <p className="result-panel__title">This fund can't help with that one</p>
                  <p>It's a requirement of the fund, not a judgement on your business.</p>
                </div>
              </div>
            )
          ) : null}
        </div>

        <StickyFooter>
          <Button size="lg" fullWidth disabled={!qualifies} onClick={() => navigate(session ? '/apply' : '/register')}>
            Save my quote &amp; apply
          </Button>
        </StickyFooter>
      </main>

      <BottomSheet open={criteriaOpen} onClose={() => setCriteriaOpen(false)} title="Full criteria">
        {ELIGIBILITY_KEYS.map((key) => (
          <section key={key} className="criteria-section">
            <h3>{criteria[key].label}</h3>
            <ul>
              {criteria[key].items.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          </section>
        ))}
      </BottomSheet>
    </div>
  )
}
