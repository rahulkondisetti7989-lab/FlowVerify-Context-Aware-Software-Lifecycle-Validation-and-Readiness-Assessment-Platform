'use client'

import { useState, type FormEvent } from 'react'
import { useRouter } from 'next/navigation'
import { ArrowRight, LoaderCircle, LockKeyhole } from 'lucide-react'

export function PasswordResetForm({ token }: { token: string }) {
  const router = useRouter()
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const [done, setDone] = useState(false)

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')
    if (newPassword !== confirmPassword) {
      setError('The passwords do not match.')
      return
    }
    setSaving(true)
    try {
      const response = await fetch('/api/auth/reset-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token, newPassword }),
      })
      const result = await response.json()
      if (!response.ok) throw new Error(result.error ?? 'Could not reset your password.')
      setDone(true)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not reset your password.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <main className="auth-page">
      <section className="auth-card" aria-labelledby="reset-title">
        <div className="auth-brand"><span className="brand-mark" aria-hidden="true"><span /><span /><span /><span /></span><span className="brand-type">flow<span>verify</span><small>ENGINEERING INTELLIGENCE</small></span></div>
        <div className="auth-intro">
          <span className="auth-icon"><LockKeyhole /></span>
          <span className="eyebrow">PASSWORD RECOVERY</span>
          <h1 id="reset-title">{done ? 'Password updated.' : 'Choose a new password.'}</h1>
          <p>{done ? 'Your other sessions have been signed out. Sign in with your new password.' : 'Use a new password with at least 10 characters. This reset link can only be used once.'}</p>
        </div>
        {!done ? <form className="auth-form" onSubmit={submit}>
          <label className="form-field">New password<input type="password" autoComplete="new-password" required minLength={10} maxLength={128} value={newPassword} onChange={(event) => setNewPassword(event.target.value)} /></label>
          <label className="form-field">Confirm new password<input type="password" autoComplete="new-password" required minLength={10} maxLength={128} value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} /></label>
          {error && <p className="form-error" role="alert">{error}</p>}
          <button className="button button-primary auth-submit" type="submit" disabled={saving}>{saving ? <LoaderCircle className="spin" /> : 'Update password'}<ArrowRight /></button>
        </form> : <button className="button button-primary auth-submit" onClick={() => router.replace('/')}><ArrowRight /> Go to sign in</button>}
        {!done && <p className="auth-local-note"><LockKeyhole /> The reset link expires after 30 minutes and is invalidated after use.</p>}
      </section>
    </main>
  )
}
