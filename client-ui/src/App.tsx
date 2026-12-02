import { useEffect, useState } from 'react'
import { Navigate, Route, Routes } from 'react-router-dom'
import type { Session } from '@supabase/supabase-js'
import { useQuery } from '@tanstack/react-query'
import { AppShell } from './app/AppShell'
import { RequireAuth } from './components/RequireAuth'
import { RequireRole } from './components/RequireRole'
import { RequireClientProgress } from './components/RequireClientProgress'
import { CardSkeleton } from './components/shared/Skeletons'
import { CalculatorProvider } from './contexts/CalculatorContext'
import { QuotePage } from './pages/QuotePage'
import { CheckPage } from './pages/CheckPage'
import { LoginPage } from './pages/LoginPage'
import { RegisterPage } from './pages/RegisterPage'
import { ResetPasswordPage } from './pages/ResetPasswordPage'
import { HomePage } from './pages/HomePage'
import { ApplyLayout, ApplicationIdRedirect, FirstIncompleteRedirect } from './features/applications/ApplyLayout'
import { BusinessChapter } from './pages/apply/BusinessChapter'
import { MoneyChapter } from './pages/apply/MoneyChapter'
import { DocumentsChapter } from './pages/apply/DocumentsChapter'
import { ReviewPage } from './pages/apply/ReviewPage'
import { ApplicationsPage } from './pages/ApplicationsPage'
import { StatusPage } from './pages/StatusPage'
import { DocumentsPage } from './pages/DocumentsPage'
import { LoansPage } from './pages/LoansPage'
import { LoanDetailsPage } from './pages/LoanDetailsPage'
import { fetchMe } from './lib/api'
import { supabase } from './lib/supabase'
import { hasAnyRole, toAppRoles } from './lib/rbac'

export function App() {
  const [session, setSession] = useState<Session | null>(null)
  const [loadingSession, setLoadingSession] = useState(true)

  useEffect(() => {
    let isMounted = true

    supabase.auth.getSession().then(({ data }) => {
      if (isMounted) {
        setSession(data.session)
        setLoadingSession(false)
      }
    })

    const {
      data: { subscription }
    } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession)
    })

    return () => {
      isMounted = false
      subscription.unsubscribe()
    }
  }, [])

  const meQuery = useQuery({
    queryKey: ['me', session?.user.id],
    queryFn: async () => {
      if (!session) {
        throw new Error('No active session.')
      }
      return fetchMe(session.access_token)
    },
    enabled: Boolean(session?.access_token)
  })

  if (loadingSession) {
    return (
      <main className="auth-wrap">
        <div className="auth-card">
          <CardSkeleton />
        </div>
      </main>
    )
  }

  const protectedReady = Boolean(session && meQuery.data)

  return (
    <CalculatorProvider>
      <Routes>
        {/* Public routes */}
        <Route path="/" element={<QuotePage session={session} />} />
        <Route path="/check" element={<CheckPage session={session} />} />
        {/* The old checklist and its two result pages are now /check, inline. */}
        <Route path="/eligibility" element={<Navigate to="/check" replace />} />
        <Route path="/eligibility/*" element={<Navigate to="/check" replace />} />
        <Route path="/login" element={<LoginPage />} />
        <Route path="/register" element={<RegisterPage />} />
        {/* Public on purpose: the password-recovery email lands here carrying
            its own token, and the visitor is by definition unable to sign in. */}
        <Route path="/reset-password" element={<ResetPasswordPage />} />

        {/* Protected routes */}
        <Route element={<RequireAuth session={session} />}>
          {protectedReady ? (
            <Route
              element={
                <RequireRole
                  isAllowed={hasAnyRole(toAppRoles(meQuery.data!.roles), ['Client'])}
                  onSignOut={() => {
                    supabase.auth.signOut().catch(() => {})
                  }}
                />
              }
            >
              <Route element={<AppShell session={session as Session} me={meQuery.data!} />}>
                <Route element={<RequireClientProgress session={session as Session} />}>
                  <Route path="/home" element={<HomePage session={session as Session} me={meQuery.data!} />} />
                  <Route path="/status" element={<StatusPage session={session as Session} me={meQuery.data!} />} />
                  {/* Guarded like /home and /status: a client with no
                      applications at all has nothing to list, so they go
                      straight into the wizard rather than to an empty table. */}
                  <Route path="/applications" element={<ApplicationsPage session={session as Session} me={meQuery.data!} />} />
                  {/* Now the read-only Review screen (phase 4). */}
                  <Route path="/applications/:id" element={<ApplicationIdRedirect />} />
                </Route>
                {/* The application chapters share one draft through ApplyLayout. */}
                <Route path="/apply" element={<ApplyLayout session={session as Session} me={meQuery.data!} />}>
                  <Route index element={<FirstIncompleteRedirect />} />
                  <Route path="business" element={<BusinessChapter />} />
                  <Route path="money" element={<MoneyChapter />} />
                  <Route path="documents" element={<DocumentsChapter />} />
                  <Route path="review" element={<ReviewPage />} />
                  <Route path="*" element={<Navigate to="/apply" replace />} />
                </Route>
                <Route path="/documents" element={<DocumentsPage session={session as Session} me={meQuery.data!} />} />
                <Route path="/loans" element={<LoansPage session={session as Session} />} />
                <Route path="/loans/:id" element={<LoanDetailsPage session={session as Session} />} />
                <Route path="/dashboard" element={<Navigate to="/home" replace />} />
              </Route>
            </Route>
          ) : (
            <Route
              path="*"
              element={
                <main className="auth-wrap">
                  <div className="auth-card">
                    {meQuery.isError ? <p>Could not load your profile. Refresh to retry.</p> : <CardSkeleton />}
                  </div>
                </main>
              }
            />
          )}
        </Route>

        <Route path="*" element={<Navigate to={session ? '/home' : '/'} replace />} />
      </Routes>
    </CalculatorProvider>
  )
}
