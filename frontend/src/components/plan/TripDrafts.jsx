import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import api from '../../utils/api.js'
import { useTripInProgress } from '../../store/tripInProgress.js'
import { parseDay } from '../../utils/planDays.js'
import styles from './TripDrafts.module.css'

// Kept while the app is open, so Plan shows the drafts at once on a revisit
let cached = null

function shortDay(iso) {
  return parseDay(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
}

function savedAgo(when) {
  const minutes = Math.max(0, Math.round((Date.now() - new Date(when).getTime()) / 60000))
  if (minutes < 1) return 'Saved just now'
  if (minutes < 60) return `Saved ${minutes} minute${minutes === 1 ? '' : 's'} ago`
  const hours = Math.round(minutes / 60)
  if (hours < 24) return `Saved ${hours} hour${hours === 1 ? '' : 's'} ago`
  return `Saved ${new Date(when).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}`
}

// Trips started on New trip and saved for later: after ten minutes away, or on Back
export default function TripDrafts({ note = '', noteIsError = false }) {
  const navigate = useNavigate()
  const [drafts, setDrafts] = useState(cached || [])
  // "Saved in Drafts" belongs to the trip just saved: gone once a draft is deleted
  const [shownNote, setShownNote] = useState(note)
  const [confirming, setConfirming] = useState('')
  const [error, setError] = useState('')

  useEffect(() => {
    api.get('/api/v1/trip-drafts')
      .then(({ data }) => { cached = data.data || []; setDrafts(cached) })
      .catch(() => {})
  }, [])

  function carryOn(draft) {
    useTripInProgress.getState().open(draft)
    navigate('/trips/new')
  }

  async function remove(draft) {
    setError('')
    try {
      await api.delete(`/api/v1/trip-drafts/${draft.id}`)
      cached = drafts.filter((d) => d.id !== draft.id)
      setDrafts(cached)
      setShownNote('')
      if (useTripInProgress.getState().draftId === draft.id) useTripInProgress.getState().clear()
    } catch {
      setError("That draft didn't delete. Check your connection and try again.")
    }
    setConfirming('')
  }

  // No drafts, nothing to show: only a failed save is still worth saying
  if (!drafts.length && !(noteIsError && shownNote)) return null

  return (
    <section id="drafts" aria-label="Trip drafts" className={styles.section}>
      <p className={styles.label}>Drafts</p>
      {shownNote && <p className={styles.note} role="status">{shownNote}</p>}
      {error && <p className={styles.note} role="alert">{error}</p>}
      <div className={styles.list}>
        {drafts.map((draft) => (
          <article key={draft.id} className={styles.card}>
            <div className={styles.text}>
              <h3 className={styles.name}>{draft.name || draft.destination || 'Untitled trip'}</h3>
              <p className={styles.meta}>
                {[
                  draft.name && draft.destination,
                  draft.start_date && draft.end_date && `${shortDay(draft.start_date)} to ${shortDay(draft.end_date)}`,
                ].filter(Boolean).join(' · ') || 'No dates yet'}
              </p>
              <p className={styles.saved}>{savedAgo(draft.updated_at)}</p>
            </div>
            {confirming === draft.id ? (
              <div className={styles.actions}>
                <button type="button" className={styles.primary} onClick={() => remove(draft)}>Delete draft</button>
                <button type="button" className={styles.outline} onClick={() => setConfirming('')}>Keep it</button>
              </div>
            ) : (
              <div className={styles.actions}>
                <button type="button" className={styles.primary} onClick={() => carryOn(draft)}>Continue</button>
                <button type="button" className={styles.outline} onClick={() => setConfirming(draft.id)}>Delete</button>
              </div>
            )}
          </article>
        ))}
      </div>
    </section>
  )
}
