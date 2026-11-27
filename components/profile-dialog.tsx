'use client'

import { useState, type FormEvent } from 'react'
import { X } from 'lucide-react'
import type { LocalUser } from '@/lib/local-auth'

export function ProfileDialog({ user, onClose, onUserUpdated }: {
  user: LocalUser
  onClose: () => void
  onUserUpdated: (user: LocalUser) => void
}) {
  const [displayName, setDisplayName] = useState(user.displayName)
  const [email, setEmail] = useState(user.email)
  const [avatar, setAvatar] = useState(user.avatar)
  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [profileError, setProfileError] = useState('')
  const [passwordError, setPasswordError] = useState('')
  const [notice, setNotice] = useState('')
  const [savingProfile, setSavingProfile] = useState(false)
  const [savingPassword, setSavingPassword] = useState(false)

  async function saveProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setSavingProfile(true)
    setProfileError('')
    setNotice('')
    try {
      const response = await fetch('/api/auth/profile', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ displayName, email, avatar }),
      })
      const result = await response.json()
      if (!response.ok) throw new Error(result.error ?? 'Could not update your profile.')
      onUserUpdated(result.user)
      setNotice('Profile saved.')
    } catch (cause) {
      setProfileError(cause instanceof Error ? cause.message : 'Could not update your profile.')
    } finally {
      setSavingProfile(false)
    }
  }

  async function changePassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setSavingPassword(true)
    setPasswordError('')
    setNotice('')
    if (newPassword !== confirmPassword) {
      setPasswordError('The new passwords do not match.')
      setSavingPassword(false)
      return
    }
    try {
      const response = await fetch('/api/auth/password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ currentPassword, newPassword }),
      })
      const result = await response.json()
      if (!response.ok) throw new Error(result.error ?? 'Could not change your password.')
      onUserUpdated(result.user)
      setCurrentPassword('')
      setNewPassword('')
      setConfirmPassword('')
      setNotice('Password changed. Your current session remains active.')
    } catch (cause) {
      setPasswordError(cause instanceof Error ? cause.message : 'Could not change your password.')
    } finally {
      setSavingPassword(false)
    }
  }

  return (
    <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}>
      <section className="project-modal profile-modal" role="dialog" aria-modal="true" aria-labelledby="profile-title">
        <div className="modal-heading">
          <div><span className="eyebrow">LOCAL WORKSPACE ACCOUNT</span><h2 id="profile-title">Profile & security</h2><p>Update your profile and local sign-in password.</p></div>
          <button className="icon-button" type="button" onClick={onClose} aria-label="Close profile"><X /></button>
        </div>
        <div className="profile-summary"><span className="profile-avatar profile-avatar-large">{user.avatar}</span><span><strong>{user.displayName}</strong><small>{user.email}</small></span></div>
        <form className="profile-form" onSubmit={saveProfile}>
          <span className="eyebrow">PROFILE DETAILS</span>
          <div className="form-grid">
            <label className="form-field">Display name<input autoComplete="name" required maxLength={80} value={displayName} onChange={(event) => setDisplayName(event.target.value)} /></label>
            <label className="form-field">Email address<input type="email" autoComplete="email" required maxLength={254} value={email} onChange={(event) => setEmail(event.target.value)} /></label>
            <label className="form-field">Avatar initials<input required maxLength={3} pattern="[A-Za-z0-9]{1,3}" value={avatar} onChange={(event) => setAvatar(event.target.value.toUpperCase())} /><small>1–3 letters or numbers</small></label>
          </div>
          {profileError && <p className="form-error" role="alert">{profileError}</p>}
          <button className="button button-quiet" type="submit" disabled={savingProfile}>{savingProfile ? 'Saving…' : 'Save profile'}</button>
        </form>
        <form className="profile-form password-form" onSubmit={changePassword}>
          <span className="eyebrow">CHANGE PASSWORD</span>
          <div className="form-grid">
            <label className="form-field form-wide">Current password<input type="password" autoComplete="current-password" required maxLength={128} value={currentPassword} onChange={(event) => setCurrentPassword(event.target.value)} /></label>
            <label className="form-field">New password<input type="password" autoComplete="new-password" required minLength={10} maxLength={128} value={newPassword} onChange={(event) => setNewPassword(event.target.value)} /><small>At least 10 characters</small></label>
            <label className="form-field">Confirm new password<input type="password" autoComplete="new-password" required minLength={10} maxLength={128} value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} /></label>
          </div>
          {passwordError && <p className="form-error" role="alert">{passwordError}</p>}
          <button className="button button-quiet" type="submit" disabled={savingPassword}>{savingPassword ? 'Changing…' : 'Change password'}</button>
        </form>
        {notice && <p className="profile-notice" role="status">{notice}</p>}
        <p className="auth-local-note"><span>Changing the password signs out other local sessions. If Gmail recovery is configured, you can request a single-use reset link from the sign-in screen.</span></p>
      </section>
    </div>
  )
}
