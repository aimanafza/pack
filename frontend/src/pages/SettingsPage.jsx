import { useState } from 'react'
import api from '../utils/api.js'
import useStore from '../store/index.js'
import ChoicePills from '../components/wardrobe/ChoicePills.jsx'
import UnitsFields from '../components/settings/UnitsFields.jsx'
import CalendarConnect from '../components/settings/CalendarConnect.jsx'
import LocationSetting from '../components/settings/LocationSetting.jsx'
import { useSearchParams } from 'react-router-dom'
import { GENDERS, preferencesFrom } from '../components/profile/PreferencesFields.jsx'
import BackLink from '../components/ui/BackLink.jsx'
import { useAuth } from '../hooks/useAuth.js'
import styles from '../components/settings/Settings.module.css'

const SAVE_FAILED = "That didn't save. Check your connection and try again."

function Section({ label, hint, children }) {
  return (
    <section className={styles.section} aria-label={label}>
      <div className={styles.sectionHead}>
        <p className={styles.sectionLabel}>{label}</p>
        {hint && <p className={styles.sectionHint}>{hint}</p>}
      </div>
      <div className={styles.sectionBody}>{children}</div>
    </section>
  )
}

function NameField({ user }) {
  const updateUser = useStore((s) => s.updateUser)
  const [name, setName] = useState(user.name || '')
  const [saving, setSaving] = useState(false)
  const [status, setStatus] = useState('')
  const changed = name.trim() && name.trim() !== user.name

  async function save(e) {
    e.preventDefault()
    if (!changed) return
    setSaving(true)
    setStatus('')
    try {
      const { data } = await api.patch('/api/v1/auth/me/name', { name })
      updateUser({ name: data.data.name })
      setName(data.data.name)
      setStatus('Saved')
    } catch {
      setStatus(SAVE_FAILED)
    } finally {
      setSaving(false)
    }
  }

  return (
    <form className={styles.field} onSubmit={save}>
      <label className={styles.fieldLabel} htmlFor="settings-name">Name</label>
      <div className={styles.inlineRow}>
        <input
          id="settings-name"
          className={styles.input}
          value={name}
          maxLength={60}
          autoComplete="name"
          onChange={(e) => { setName(e.target.value); setStatus('') }}
        />
        <button type="submit" className={styles.btnPrimary} disabled={!changed || saving}>
          {saving ? 'Saving...' : 'Save'}
        </button>
      </div>
      {status && (
        <p className={status === 'Saved' ? styles.saved : styles.error} role={status === 'Saved' ? 'status' : 'alert'}>
          {status}
        </p>
      )}
    </form>
  )
}

function GenderField({ user }) {
  const updatePreferences = useStore((s) => s.updatePreferences)
  const [error, setError] = useState('')
  const value = user.preferences?.gender || ''

  async function change(gender) {
    const previous = user.preferences
    setError('')
    updatePreferences({ ...preferencesFrom(previous), gender })
    try {
      const { data } = await api.patch('/api/v1/auth/me/preferences', { ...preferencesFrom(previous), gender })
      updatePreferences(data.data.preferences)
    } catch {
      updatePreferences(previous)
      setError(SAVE_FAILED)
    }
  }

  return (
    <div className={styles.field}>
      <p className={styles.fieldLabel} id="settings-gender">Gender</p>
      <ChoicePills
        options={GENDERS}
        value={value}
        onChange={change}
        labelledBy="settings-gender"
        customPlaceholder="Or describe it in your own words"
        customLabel="Describe your gender in your own words"
      />
      {error && <p className={styles.error} role="alert">{error}</p>}
    </div>
  )
}

function WarningIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 14 14" fill="none" aria-hidden="true">
      <path d="M7 1.5 13 12.5H1L7 1.5Z" stroke="currentColor" strokeWidth="1.1" strokeLinejoin="round" />
      <path d="M7 5.5v3.2" stroke="currentColor" strokeWidth="1.1" strokeLinecap="round" />
      <circle cx="7" cy="10.4" r="0.65" fill="currentColor" />
    </svg>
  )
}

// Log out (phones only: laptops use the sidebar) and the delete request, on one line
function AccountActions({ user }) {
  const { logout } = useAuth()
  const updateUser = useStore((s) => s.updateUser)
  const [open, setOpen] = useState(false)
  const [reason, setReason] = useState('')
  const [sending, setSending] = useState(false)
  const [error, setError] = useState('')

  async function send() {
    setSending(true)
    setError('')
    try {
      const { data } = await api.post('/api/v1/auth/me/deletion-request', { reason })
      updateUser({ deletion_requested_at: data.data.deletion_requested_at })
      setOpen(false)
    } catch (err) {
      setError(err.response?.data?.detail || "Your request didn't send. Try again in a minute, or email hey@textpack.co.")
    } finally {
      setSending(false)
    }
  }

  const requestedOn = user.deletion_requested_at
    ? new Date(user.deletion_requested_at).toLocaleDateString(undefined, { day: 'numeric', month: 'long' })
    : null

  return (
    <section className={`${styles.section} ${styles.actionsSection}`} aria-label="Log out and delete account">
      <div className={styles.sectionBody}>
        <div className={styles.actionRow}>
          <button type="button" className={`${styles.btnPrimary} ${styles.phoneOnly}`} onClick={logout}>
            Log out
          </button>
          {!requestedOn && !open && (
            <button type="button" className={styles.btnDanger} onClick={() => setOpen(true)}>
              <WarningIcon />
              Delete my account
            </button>
          )}
        </div>

        {requestedOn && (
          <p className={styles.note} role="status">
            You asked us to delete your account on {requestedOn}. We&apos;ll email {user.email} once it&apos;s done.
          </p>
        )}

        {open && (
          <div className={styles.field}>
            <p className={styles.dangerNote}>
              <WarningIcon />
              <span>
                We&apos;ll delete your wardrobe, trips, looks and avatar, and email {user.email} once
                it&apos;s done. This can&apos;t be undone.
              </span>
            </p>
            <label className={styles.fieldLabel} htmlFor="settings-delete-reason">Anything we should know? (optional)</label>
            <textarea
              id="settings-delete-reason"
              className={styles.textarea}
              rows={3}
              maxLength={1000}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
            <div className={styles.inlineRow}>
              <button type="button" className={styles.btnDanger} onClick={send} disabled={sending}>
                {sending ? 'Sending...' : 'Send request'}
              </button>
              <button type="button" className={styles.btnQuiet} onClick={() => setOpen(false)} disabled={sending}>
                Keep my account
              </button>
            </div>
            {error && <p className={styles.error} role="alert">{error}</p>}
          </div>
        )}
      </div>
    </section>
  )
}

export default function SettingsPage() {
  const user = useStore((s) => s.user)
  const [searchParams] = useSearchParams()
  // Back from Google or Microsoft: say how connecting went
  const calendarNote = {
    connected: 'Calendar connected. PACK will dress you for what is on.',
    cancelled: 'Calendar not connected.',
    error: "That calendar didn't connect. Try again, or use a calendar link.",
  }[searchParams.get('calendar')] || ''

  if (!user) return <div className={styles.page} aria-busy="true" />

  return (
    <div className={styles.page}>
      <BackLink to="/profile">Profile</BackLink>
      <h1 className={styles.title}>Settings</h1>

      <Section label="Account">
        <NameField user={user} />
        <div className={styles.field}>
          <p className={styles.fieldLabel}>Email</p>
          <p className={styles.value}>{user.email}</p>
        </div>
      </Section>

      <Section label="About you" hint="Your avatar and every look are drawn to match, alongside your photos.">
        <GenderField user={user} />
      </Section>

      <Section label="Units" hint="How weights and heights show across PACK.">
        <UnitsFields />
      </Section>

      <Section
        label="Location"
        hint="PACK uses your location only to check the weather, so each look suits the day. Turn it on or off any time."
      >
        <LocationSetting />
      </Section>

      <Section
        label="Calendar"
        hint="PACK styles each day by its weather. With your calendar, it also dresses you for what's on. Connect or disconnect it any time."
      >
        {calendarNote && <p className={styles.calendarNote}>{calendarNote}</p>}
        <CalendarConnect back="/settings" />
      </Section>

      <AccountActions user={user} />
    </div>
  )
}
