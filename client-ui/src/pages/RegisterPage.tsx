import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useCalculator } from '../contexts/CalculatorContext'
import { allYes, groupDigits } from '../features/quote/quoteRules'
import { createDraftFromQuote, POPIA_CONSENT_PROMPT, savePendingQuote } from '../lib/pendingQuote'
import { activeTenant } from '../../../packages/tenant-config'
import { focusFirstInvalidField, type FieldErrorMap } from '../components/shared/FieldError'
import { Button, buttonClassName } from '../../../packages/ui-kit/components/Button'
import { CheckboxCard } from '../../../packages/ui-kit/components/CheckboxCard'
import { Icon } from '../../../packages/ui-kit/components/Icon'
import { StatusPill } from '../../../packages/ui-kit/components/StatusPill'
import { StickyFooter } from '../../../packages/ui-kit/components/StickyFooter'
import { TextField } from '../../../packages/ui-kit/components/TextField'

type RegisterField = 'firstName' | 'lastName' | 'phoneNumber' | 'email' | 'password'

/**
 * Attribute a Supabase Auth error to the input that caused it.
 *
 * Supabase returns prose, not a field name, so this is the one place in the app
 * where matching on English is unavoidable — signUp is not our API and has no
 * structured `errors` array to read (unlike everything behind lib/api.ts, which
 * goes through ApiError). Anything unmatched falls through to the banner rather
 * than being guessed onto a field, so a wording change upstream degrades to the
 * old behaviour instead of pointing at the wrong input.
 */
function attributeSignUpError(message: string): { field: RegisterField; message: string } | null {
  const text = message.toLowerCase()

  if (text.includes('password')) return { field: 'password', message }
  if (text.includes('already registered') || text.includes('already been registered')) {
    return { field: 'email', message: 'An account with this email already exists. Try signing in instead.' }
  }
  if (text.includes('email')) return { field: 'email', message }
  if (text.includes('phone')) return { field: 'phoneNumber', message }

  return null
}

/**
 * Client-side checks, run before the network call so obvious mistakes are
 * caught without a round trip. Deliberately weaker than the server's rules —
 * this is a convenience, not the control.
 */
function validateRegistration(values: Record<RegisterField, string>): FieldErrorMap {
  const errors: FieldErrorMap = {}

  if (!values.firstName.trim()) errors.firstName = 'Enter your first name.'
  if (!values.lastName.trim()) errors.lastName = 'Enter your last name.'

  const phone = values.phoneNumber.replace(/[\s-]/g, '')
  if (!phone) {
    errors.phoneNumber = 'Enter your phone number.'
  } else if (!/^(\+27|0)[6-8]\d{8}$/.test(phone)) {
    // South African mobile numbers: 06/07/08 prefixes, 9 digits after the
    // leading 0, or the +27 international form.
    errors.phoneNumber = 'Enter a valid South African mobile number, e.g. 081 234 5678.'
  }

  if (!values.email.trim()) {
    errors.email = 'Enter your email address.'
  } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(values.email.trim())) {
    errors.email = 'Enter a valid email address.'
  }

  if (!values.password) {
    errors.password = 'Choose a password.'
  } else if (values.password.length < 8) {
    errors.password = 'Password must be at least 8 characters.'
  }

  return errors
}

/** Where "I already have an account" and the duplicate-email hint send people. */
const SIGN_IN_NEXT = '/login?next=/apply'

/**
 * Screen 3 · Save your quote (`/register`). Account creation, framed as saving
 * the quote: on success the draft already holds the amount, term and answers
 * (plan phase 3 §4.6).
 */
export function RegisterPage() {
  const navigate = useNavigate()
  const selfCheck = activeTenant().features.eligibilitySelfCheck
  const { amount, term, eligibility, clearQuote } = useCalculator()
  const [firstName, setFirstName] = useState('')
  const [lastName, setLastName] = useState('')
  const [phoneNumber, setPhoneNumber] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [consent, setConsent] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [errors, setErrors] = useState<FieldErrorMap>({})
  const [loading, setLoading] = useState(false)
  const [checkEmail, setCheckEmail] = useState(false)

  // Clear a field's error as soon as the user edits it — leaving a stale
  // message under an input the user has already fixed reads as unresponsive.
  function clearError(field: RegisterField | 'consent') {
    setErrors((prev) => (prev[field] ? { ...prev, [field]: undefined } : prev))
  }

  const qualifies = allYes(eligibility)
  const hasQuote = amount > 0

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault()
    setError(null)

    const validationErrors = validateRegistration({ firstName, lastName, phoneNumber, email, password })
    if (!consent) validationErrors.consent = 'Tick the box to agree, so we can assess your application.'
    if (Object.values(validationErrors).some(Boolean)) {
      setErrors(validationErrors)
      focusFirstInvalidField(validationErrors)
      return
    }

    setErrors({})
    setLoading(true)

    const { data, error: signUpError } = await supabase.auth.signUp({
      email,
      password,
      options: {
        data: {
          first_name: firstName.trim(),
          last_name: lastName.trim(),
          full_name: `${firstName.trim()} ${lastName.trim()}`.trim(),
          phone_number: phoneNumber.trim()
        }
      }
    })
    if (signUpError) {
      setLoading(false)
      const attributed = attributeSignUpError(signUpError.message)
      if (attributed) {
        const next = { [attributed.field]: attributed.message }
        setErrors(next)
        focusFirstInvalidField(next)
      } else {
        setError(signUpError.message)
      }
      return
    }

    // No quote (a direct visit to /register): nothing to hand over.
    const pending = hasQuote ? { amount, term, eligibility, consentAt: new Date().toISOString() } : null

    if (!data.session) {
      // Email confirmation is on: the draft is created on the first
      // signed-in load instead (ApplyPage, via takePendingQuote).
      if (pending) savePendingQuote(pending)
      setLoading(false)
      setCheckEmail(true)
      return
    }

    if (pending) {
      try {
        await createDraftFromQuote(data.session.access_token, pending)
        clearQuote()
      } catch {
        // The account exists either way. Hand the quote to ApplyPage, which
        // retries on load, rather than leave the applicant on this form.
        savePendingQuote(pending)
      }
    }
    navigate('/apply') // '/apply/business' once phase 4's chapter routes land
  }

  if (checkEmail) {
    return (
      <div className="public-page">
        <header className="flow-header">
          <span />
        </header>
        <main id="main" className="public-page__main">
          <div className="public-page__intro">
            <h1>Check your email</h1>
            <p className="public-page__sub">
              We've sent a link to <strong>{email}</strong>. Open it to confirm your account, then sign in. Your quote is
              saved on this device until you do.
            </p>
          </div>
          <Button as="link" to={SIGN_IN_NEXT} variant="secondary">
            Go to sign in
          </Button>
        </main>
      </div>
    )
  }

  return (
    <div className="public-page">
      <header className="flow-header">
        <Link to={selfCheck ? '/check' : '/'} className="ui-icon-button" aria-label={selfCheck ? 'Back to the questions' : 'Back to your quote'}>
          <Icon name="chevron-left" />
        </Link>
        {qualifies && hasQuote ? (
          <StatusPill tone="verified">
            Likely to qualify · <span className="ui-money">R {groupDigits(amount)}</span>
          </StatusPill>
        ) : null}
      </header>

      <main id="main" className="public-page__main">
        <div className="public-page__intro">
          <h1>Save your quote</h1>
          <p className="public-page__sub">Create an account so your answers are kept. You'll see every update here, in the app.</p>
        </div>

        {/* `field` doubles as the input id and the error key — see
            packages/ui-kit/components/FieldError.tsx. */}
        <form onSubmit={onSubmit} className="register-form" noValidate>
          <div className="register-form__names">
            <TextField
              field="firstName"
              label="First name"
              value={firstName}
              onChange={(e) => { setFirstName(e.target.value); clearError('firstName') }}
              error={errors.firstName}
              autoComplete="given-name"
              required
            />
            <TextField
              field="lastName"
              label="Last name"
              value={lastName}
              onChange={(e) => { setLastName(e.target.value); clearError('lastName') }}
              error={errors.lastName}
              autoComplete="family-name"
              required
            />
          </div>
          <TextField
            field="phoneNumber"
            label="Phone number"
            type="tel"
            inputMode="tel"
            value={phoneNumber}
            onChange={(e) => { setPhoneNumber(e.target.value); clearError('phoneNumber') }}
            error={errors.phoneNumber}
            autoComplete="tel"
            required
          />
          <TextField
            field="email"
            label="Email address"
            type="email"
            value={email}
            onChange={(e) => { setEmail(e.target.value); clearError('email') }}
            error={errors.email}
            helper={
              errors.email?.includes('already exists') ? (
                <Link to={SIGN_IN_NEXT}>Sign in instead</Link>
              ) : undefined
            }
            autoComplete="email"
            required
          />
          <div className="register-form__password">
            <TextField
              field="password"
              label="Password"
              type={showPassword ? 'text' : 'password'}
              value={password}
              onChange={(e) => { setPassword(e.target.value); clearError('password') }}
              error={errors.password}
              helper="At least 8 characters."
              autoComplete="new-password"
              minLength={8}
              required
            />
            <Button
              variant="text"
              className="register-form__show"
              aria-pressed={showPassword}
              aria-controls="password"
              onClick={() => setShowPassword((v) => !v)}
            >
              {showPassword ? 'Hide' : 'Show'}
            </Button>
          </div>

          <CheckboxCard
            field="consent"
            checked={consent}
            onChange={(v) => { setConsent(v); clearError('consent') }}
            title={POPIA_CONSENT_PROMPT}
            error={errors.consent}
            required
          />

          {error ? <p className="ui-field__error" role="alert"><Icon name="alert" /> {error}</p> : null}

          <StickyFooter
            note={
              <Link to={SIGN_IN_NEXT} className={buttonClassName({ variant: 'text' })}>
                I already have an account
              </Link>
            }
          >
            <Button type="submit" size="lg" fullWidth loading={loading}>
              Create account &amp; start
            </Button>
          </StickyFooter>
        </form>
      </main>
    </div>
  )
}
