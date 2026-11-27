'use client'

import { useState, type FormEvent } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import useSWR from 'swr'
import { ArrowRight, LoaderCircle, LockKeyhole, ShieldCheck } from 'lucide-react'
import { FlowVerifyDashboard } from '@/components/flowverify-dashboard'
import type { LocalUser } from '@/lib/local-auth'

type SessionState = { user: LocalUser | null; setupRequired: boolean }
type AuthMode = 'login' | 'signup'

async function fetchSession(url: string): Promise<SessionState> {
  const response = await fetch(url)
  const result = await response.json()
  if (!response.ok) throw new Error(result.error ?? 'Could not load the account.')
  return result
}

export function FlowVerifyApp({ initialMode = 'login' }: { initialMode?: AuthMode }) {
  const { data, error, isLoading, mutate } = useSWR<SessionState>('/api/auth/session', fetchSession, { revalidateOnFocus: false })

  if (isLoading) {
    return <main className="auth-loading"><LoaderCircle className="spin" /><span>Loading your workspace…</span></main>
  }
  if (error) {
    return <main className="auth-loading"><strong>Couldn’t load your local account</strong><span>{error.message}</span><button className="button button-quiet" onClick={() => mutate()}>Try again</button></main>
  }
  if (!data?.user) {
    return <LocalAuthScreen setupRequired={data?.setupRequired ?? true} initialMode={initialMode} onAuthenticated={() => mutate()} />
  }

  return (
    <FlowVerifyDashboard
      user={data.user}
      onUserUpdated={(user) => mutate((current) => current ? { ...current, user } : current, { revalidate: false })}
      onSignOut={async () => {
        const response = await fetch('/api/auth/logout', { method: 'POST' })
        const result = await response.json()
        if (!response.ok) throw new Error(result.error ?? 'Could not sign out.')
        await mutate()
      }}
    />
  )
}

function LocalAuthScreen({ setupRequired, initialMode, onAuthenticated }: { setupRequired: boolean; initialMode: AuthMode; onAuthenticated: () => void }) {
  const router = useRouter()
  const signupMode = !setupRequired && initialMode === 'signup'
  const [displayName, setDisplayName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [forgotPassword, setForgotPassword] = useState(false)
  const [notice, setNotice] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setSubmitting(true)
    setError('')
    setNotice('')
    try {
      if (forgotPassword) {
        const response = await fetch('/api/auth/forgot-password', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email }),
        })
        const result = await response.json()
        if (!response.ok) throw new Error(result.error ?? 'Could not request a password reset.')
        setNotice(result.message)
        return
      }

      const creatingAccount = setupRequired || signupMode
      const response = await fetch(creatingAccount ? '/api/auth/setup' : '/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...(creatingAccount ? { displayName } : {}), email, password }),
      })
      const result = await response.json()
      if (!response.ok) throw new Error(result.error ?? 'Could not authenticate.')
      onAuthenticated()
      if (signupMode) router.replace('/')
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not authenticate.')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <main className="auth-page">
      <section className="auth-card" aria-labelledby="auth-title">
        <div className="auth-brand"><span className="brand-mark" aria-hidden="true"><span /><span /><span /><span /></span><span className="brand-type">flow<span>verify</span><small>ENGINEERING INTELLIGENCE</small></span></div>
        <div className="auth-intro">
          <span className="auth-icon">{setupRequired ? <ShieldCheck /> : forgotPassword ? <LockKeyhole /> : signupMode ? <ShieldCheck /> : <LockKeyhole />}</span>
          <span className="eyebrow">{setupRequired ? 'LOCAL ACCOUNT SETUP' : forgotPassword ? 'PASSWORD RECOVERY' : signupMode ? 'CREATE ACCOUNT' : 'WELCOME BACK'}</span>
          <h1 id="auth-title">{setupRequired ? 'Create your workspace account.' : forgotPassword ? 'Reset your password.' : signupMode ? 'Create your account.' : 'Sign in to your workspace.'}</h1>
          <p>{setupRequired ? 'Set up the first account for this local FlowVerify workspace.' : forgotPassword ? 'We’ll email a single-use reset link if this address belongs to your workspace.' : signupMode ? 'Create an account to access this local FlowVerify workspace.' : 'Use the email and password you set up for this local workspace.'}</p>
        </div>
        <form className="auth-form" onSubmit={submit}>
          {(setupRequired || signupMode) && <label className="form-field">Display name<input autoComplete="name" required maxLength={80} value={displayName} onChange={(event) => setDisplayName(event.target.value)} placeholder="Your name" /></label>}
          <label className="form-field">Email address<input type="email" autoComplete={forgotPassword ? 'email' : 'username'} required maxLength={254} value={email} onChange={(event) => setEmail(event.target.value)} placeholder="you@example.com" /></label>
          {!forgotPassword && <label className="form-field">Password<input type="password" autoComplete={setupRequired || signupMode ? 'new-password' : 'current-password'} required minLength={setupRequired || signupMode ? 10 : 1} maxLength={128} value={password} onChange={(event) => setPassword(event.target.value)} placeholder={setupRequired || signupMode ? 'At least 10 characters' : 'Your password'} /></label>}
          {error && <p className="form-error" role="alert">{error}</p>}
          {notice && <p className="profile-notice" role="status">{notice}</p>}
          <button className="button button-primary auth-submit" type="submit" disabled={submitting}>{submitting ? <LoaderCircle className="spin" /> : setupRequired ? 'Create local account' : forgotPassword ? 'Send reset link' : signupMode ? 'Create account' : 'Sign in'}<ArrowRight /></button>
        </form>
        {!setupRequired && (forgotPassword
          ? <button className="auth-secondary-action" onClick={() => { setForgotPassword(false); setError(''); setNotice('') }}>Back to sign in</button>
          : signupMode
            ? <Link className="auth-secondary-action" href="/">Already have an account? Sign in</Link>
            : <><Link className="auth-secondary-action" href="/signup">Create an account</Link><button className="auth-secondary-action" onClick={() => { setForgotPassword(true); setPassword(''); setError(''); setNotice('') }}>Forgot password?</button></>)}
        <p className="auth-local-note"><LockKeyhole /> Passwords are never emailed or stored in plaintext. Password reset uses a single-use link that expires after 30 minutes.</p>
        <p className="auth-local-note"><span>Local demo authentication. This is not a production identity service.</span></p>
      </section>
    </main>
  )
}
