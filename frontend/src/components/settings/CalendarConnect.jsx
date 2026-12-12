import { useEffect, useState } from 'react'
import api from '../../utils/api.js'
import styles from './CalendarConnect.module.css'

const NAMES = { google: 'Google Calendar', outlook: 'Outlook', ics: 'Calendar link' }

// Connect a calendar so each day's look suits what's on. Used in onboarding and Settings.
// `back` is the page Google or Microsoft return to after the member says yes.
export default function CalendarConnect({ back = '/settings', onChange }) {
  const [status, setStatus] = useState(null)
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const [linkOpen, setLinkOpen] = useState(false)
  const [link, setLink] = useState('')

  useEffect(() => {
    api.get('/api/v1/calendar/status')
      .then(({ data }) => setStatus(data.data))
      .catch(() => setStatus({ provider: '', available: { ics: true } }))
  }, [])

  function update(next) {
    setStatus(next)
    onChange?.(next)
  }

  async function connect(provider) {
    setBusy(provider)
    setError('')
    try {
      const { data } = await api.get(`/api/v1/calendar/${provider}/start`, { params: { back } })
      window.location.assign(data.data.url)
    } catch (e) {
      setError(e.response?.data?.detail || "That calendar didn't open. Try again in a moment.")
      setBusy('')
    }
  }

  async function connectLink(e) {
    e.preventDefault()
    setBusy('ics')
    setError('')
    try {
      const { data } = await api.post('/api/v1/calendar/link', { url: link.trim() })
      update(data.data)
      setLink('')
      setLinkOpen(false)
    } catch (err) {
      setError(err.response?.data?.detail || "PACK couldn't read that calendar. Check the link and try again.")
    } finally {
      setBusy('')
    }
  }

  async function disconnect() {
    setBusy('off')
    setError('')
    try {
      const { data } = await api.delete('/api/v1/calendar')
      update(data.data)
    } catch {
      setError("Your calendar didn't disconnect. Try again.")
    } finally {
      setBusy('')
    }
  }

  if (!status) return <p className={styles.note}>Checking your calendar...</p>

  if (status.provider) {
    return (
      <div className={styles.wrap}>
        <p className={styles.connected}>
          {NAMES[status.provider]} connected{status.account ? `: ${status.account}` : ''}
        </p>
        {status.error && <p className={styles.error} role="alert">{status.error}</p>}
        <p className={styles.note}>PACK dresses you for your weather and what&apos;s on your calendar.</p>
        <div className={styles.row}>
          <button type="button" className={styles.quiet} onClick={disconnect} disabled={busy === 'off'}>
            {busy === 'off' ? 'Disconnecting...' : 'Disconnect calendar'}
          </button>
        </div>
        {error && <p className={styles.error} role="alert">{error}</p>}
      </div>
    )
  }

  const available = status.available || {}
  return (
    <div className={styles.wrap}>
      <div className={styles.row}>
        {/* Paused for now: mentioned, but not connectable yet */}
        {available.google_soon && !available.google && (
          <button type="button" className={`${styles.option} ${styles.optionSoon}`} disabled>
            Google Calendar · Coming soon
          </button>
        )}
        {available.google && (
          <button type="button" className={styles.option} onClick={() => connect('google')} disabled={!!busy}>
            {busy === 'google' ? 'Opening Google...' : 'Google Calendar'}
          </button>
        )}
        {available.outlook && (
          <button type="button" className={styles.option} onClick={() => connect('outlook')} disabled={!!busy}>
            {busy === 'outlook' ? 'Opening Outlook...' : 'Outlook'}
          </button>
        )}
        <button
          type="button"
          className={`${styles.option} ${linkOpen ? styles.optionOn : ''}`}
          aria-expanded={linkOpen}
          onClick={() => setLinkOpen(!linkOpen)}
          disabled={!!busy && busy !== 'ics'}
        >
          Apple or another calendar
        </button>
      </div>

      {linkOpen && (
        <form className={styles.linkForm} onSubmit={connectLink}>
          <label className={styles.label} htmlFor="calendar-link">Your calendar&apos;s link</label>
          <input
            id="calendar-link"
            className={styles.input}
            type="url"
            inputMode="url"
            placeholder="webcal://... or https://...ics"
            value={link}
            onChange={(e) => setLink(e.target.value)}
            autoComplete="off"
          />
          <ul className={styles.help}>
            <li><strong>Apple / iCloud:</strong> in the Calendar app, share the calendar, turn on Public Calendar, and copy the link.</li>
            <li><strong>Google:</strong> Settings, pick your calendar, copy the Secret address in iCal format.</li>
            <li><strong>Outlook:</strong> Settings, Shared calendars, publish a calendar and copy the ICS link.</li>
          </ul>
          <div className={styles.row}>
            <button type="submit" className={styles.primary} disabled={busy === 'ics' || link.trim().length < 8}>
              {busy === 'ics' ? 'Reading your calendar...' : 'Connect calendar'}
            </button>
          </div>
        </form>
      )}

      {error && <p className={styles.error} role="alert">{error}</p>}
      <p className={styles.note}>
        PACK only reads the time, title and place of your events to dress you for them. It never
        changes your calendar, and you can disconnect it any time.
      </p>
    </div>
  )
}
