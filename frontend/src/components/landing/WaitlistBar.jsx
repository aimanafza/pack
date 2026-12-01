import { useState } from 'react'
import api from '../../utils/api.js'
import styles from './WaitlistBar.module.css'

const DISMISSED_KEY = 'pack_waitlist_bar_closed'

function wasDismissed() {
  try {
    return localStorage.getItem(DISMISSED_KEY) === '1'
  } catch {
    return false
  }
}

// The thin black bar across the top of the landing page: Coming Soon, and an
// email field to join the waitlist without scrolling. Closing it is remembered.
export default function WaitlistBar() {
  const [hidden, setHidden] = useState(wasDismissed)
  const [email, setEmail] = useState('')
  const [status, setStatus] = useState('idle') // idle | loading | success | error
  // What PACK says back: joined, or already asked (same email again)
  const [reply, setReply] = useState('')
  const [error, setError] = useState('')

  if (hidden) return null

  function close() {
    setHidden(true)
    try { localStorage.setItem(DISMISSED_KEY, '1') } catch { /* closes for this visit only */ }
  }

  async function join(e) {
    e.preventDefault()
    if (!email.trim()) return
    setStatus('loading')
    setError('')
    try {
      const { data } = await api.post('/waitlist', { email: email.trim() })
      setReply(data.message || "You're on the list. We'll be in touch.")
      setStatus('success')
    } catch (err) {
      const detail = err.response?.data?.detail
      setError(typeof detail === 'string' ? detail : "That didn't go through. Check your email and try again.")
      setStatus('error')
    }
  }

  return (
    <aside className={styles.bar} aria-label="Join the PACK waitlist">
      <div className={styles.inner}>
        <p className={styles.text}>
          <strong className={styles.headline}>Coming Soon</strong>
          <span className={styles.sub}>Join the waitlist.</span>
        </p>

        {status === 'success' ? (
          <p className={styles.done} role="status">{reply}</p>
        ) : (
          <form className={styles.form} onSubmit={join}>
            <label htmlFor="waitlist-bar-email" className={styles.srOnly}>Email</label>
            <input
              id="waitlist-bar-email"
              type="email"
              required
              autoComplete="email"
              placeholder="your@email.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className={styles.input}
              disabled={status === 'loading'}
            />
            <button type="submit" className={styles.button} disabled={status === 'loading'}>
              {status === 'loading' ? 'Joining...' : 'Join'}
            </button>
          </form>
        )}
      </div>

      {status === 'error' && <p className={styles.error} role="alert">{error}</p>}

      <button type="button" className={styles.close} onClick={close} aria-label="Close">
        <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true">
          <path d="M1.5 1.5l9 9M10.5 1.5l-9 9" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" />
        </svg>
      </button>
    </aside>
  )
}
