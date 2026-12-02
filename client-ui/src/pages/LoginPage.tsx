import { useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { safeNext } from '../lib/safeNext'
import { PublicNav } from '../components/shared/PublicNav'
import { activeTenant } from '../../../packages/tenant-config'
import { Button } from '../../../packages/ui-kit/components/Button'
import { Icon } from '../../../packages/ui-kit/components/Icon'
import { TextField } from '../../../packages/ui-kit/components/TextField'

export function LoginPage() {
  // Resolved at bootstrap from the hostname (see main.tsx). Called here
  // rather than at module scope: imports are evaluated before main.tsx runs
  // setActiveTenant(), so a module-level call would throw on first import.
  const tenantConfig = activeTenant()
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const [resetSent, setResetSent] = useState(false)
  const [resetting, setResetting] = useState(false)

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault()
    setError(null)
    setLoading(true)

    const { error: signInError } = await supabase.auth.signInWithPassword({ email, password })
    setLoading(false)
    if (signInError) {
      setError(signInError.message)
      return
    }

    navigate(safeNext(params.get('next')), { replace: true })
  }

  async function onForgotPassword() {
    if (!email) {
      setError('Enter your email address above first.')
      return
    }
    setResetting(true)
    setError(null)
    const { error: resetError } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: `${window.location.origin}/reset-password`
    })
    setResetting(false)
    if (resetError) {
      setError(resetError.message)
    } else {
      setResetSent(true)
    }
  }

  return (
    <div className="public-page">
      <PublicNav session={null} />
      <main id="main" className="public-page__main public-page__main--narrow">
        <div className="public-page__intro">
          <h1>Welcome back</h1>
          <p className="public-page__sub">Sign in to continue with {tenantConfig.displayName}.</p>
        </div>
        <form onSubmit={onSubmit} className="register-form">
          <TextField
            field="email"
            label="Email address"
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            autoComplete="email"
            required
          />
          <TextField
            field="password"
            label="Password"
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete="current-password"
            required
          />
          {error ? <p className="ui-field__error" role="alert"><Icon name="alert" /> {error}</p> : null}
          {resetSent ? <p className="ui-field__helper" role="status">Password reset email sent. Check your inbox.</p> : null}
          <Button type="submit" size="lg" fullWidth loading={loading}>
            Sign in
          </Button>
        </form>
        <div className="login-links">
          <Button variant="text" onClick={onForgotPassword} disabled={resetting}>
            {resetting ? 'Sending…' : 'Forgot your password?'}
          </Button>
          <p>
            New here? <Link to="/">Get a quote to start</Link>
          </p>
        </div>
      </main>
    </div>
  )
}
