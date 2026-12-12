import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import LookCollage from '../daily/LookCollage.jsx'
import Chevron from '../ui/Chevron.jsx'
import { outfitItems, packedShare } from '../../utils/planDays.js'
import styles from './DayPlanSheet.module.css'

const CATEGORY_LABELS = {
  outerwear: 'Outerwear', top: 'Top', dress: 'Dress', bottom: 'Bottom',
  shoes: 'Shoes', bag: 'Bag', accessory: 'Accessory', other: 'Piece',
}

// One day, opened up: the look and every piece in it, its other options, and a way to
// style, restyle or pick it. Today's pick counts as worn; a later day's pick is a plan.
export default function DayPlanSheet({
  day, look, forecast, trip, byId, styling, onStyle, onChoose, onClose,
}) {
  const closeRef = useRef(null)
  const [index, setIndex] = useState(look?.chosen_outfit_index ?? 0)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    closeRef.current?.focus()
    const onKey = (e) => { if (e.key === 'Escape') onClose() }
    document.addEventListener('keydown', onKey)
    const overflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.removeEventListener('keydown', onKey)
      document.body.style.overflow = overflow
    }
  }, [onClose])

  // A fresh set of options starts at the first one
  useEffect(() => { setIndex(look?.chosen_outfit_index ?? 0) }, [look?.id])

  const outfits = look?.generated_outfits || []
  const outfit = outfits[index]
  const pieces = outfitItems(outfit, byId)
  const picked = look?.status === 'chosen' && look?.chosen_outfit_index === index
  const weather = look?.weather_summary
    || (forecast
      ? `${forecast.source === 'typical' ? 'Usually ' : ''}${forecast.high_c}°C · ${forecast.condition}`
      : '')

  async function pick() {
    setSaving(true)
    setError('')
    try {
      await onChoose(day.iso, look, index)
    } catch {
      setError("Couldn't save that. Try again.")
    } finally {
      setSaving(false)
    }
  }

  async function style() {
    setError('')
    try {
      await onStyle(day.iso)
      setIndex(0)
    } catch {
      setError("PACK couldn't style this day just now. Try again in a moment.")
    }
  }

  return (
    <div className={styles.overlay} onClick={onClose}>
      <div
        className={styles.sheet}
        role="dialog"
        aria-modal="true"
        aria-labelledby="day-sheet-title"
        onClick={(e) => e.stopPropagation()}
      >
        <header className={styles.header}>
          <div>
            <p className={styles.label}>{day.isToday ? 'Today' : day.weekday}</p>
            <h2 id="day-sheet-title" className={styles.title}>{day.longLabel}</h2>
          </div>
          <button ref={closeRef} type="button" className={styles.close} onClick={onClose} aria-label="Close">
            <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true">
              <path d="M2 2l10 10M12 2L2 12" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" />
            </svg>
          </button>
        </header>

        {(weather || trip) && (
          <div className={styles.chips}>
            {weather && <span className={styles.chip}>{weather}</span>}
            {trip && (
              <Link to={`/trips/${trip.id}`} className={`${styles.chip} ${styles.tripChip}`}>
                {trip.name}
                {packedShare(trip) !== null && ` · ${packedShare(trip)}% packed`}
                <Chevron size={12} />
              </Link>
            )}
          </div>
        )}

        {styling || outfit ? (
          <div className={styles.body}>
            <div className={styles.lookCol}>
              <LookCollage items={pieces} board={outfit?.board} size="md" loading={styling} loadingText="Styling this day..." />
              {!styling && outfits.length > 1 && (
                <div className={styles.optionNav}>
                  <button type="button" className={styles.optionBtn} onClick={() => setIndex(index - 1)} disabled={index === 0} aria-label="Previous option">
                    <Chevron direction="left" />
                  </button>
                  <p className={styles.optionCount} aria-live="polite">Option {index + 1} of {outfits.length}</p>
                  <button type="button" className={styles.optionBtn} onClick={() => setIndex(index + 1)} disabled={index === outfits.length - 1} aria-label="Next option">
                    <Chevron direction="right" />
                  </button>
                </div>
              )}
            </div>

            {!styling && (
              <div className={styles.infoCol}>
                {outfit.claude_note && <p className={styles.note}>{outfit.claude_note}</p>}

                <div>
                  <p className={styles.label}>The pieces</p>
                  <ul className={styles.pieces}>
                    {pieces.map((p) => {
                      const row = (
                        <>
                          <span className={styles.pieceThumb}>
                            {p.image_url && <img src={p.image_url} alt="" loading="lazy" />}
                          </span>
                          <span className={styles.pieceText}>
                            <span className={styles.pieceName}>{p.name}</span>
                            <span className={styles.pieceCat}>{CATEGORY_LABELS[p.category] || 'Piece'}</span>
                          </span>
                        </>
                      )
                      return (
                        <li key={p.id}>
                          {p.inWardrobe
                            ? <Link to={`/wardrobe/${p.id}`} className={styles.piece}>{row}<Chevron size={12} /></Link>
                            : <span className={styles.piece}>{row}</span>}
                        </li>
                      )
                    })}
                  </ul>
                </div>

                {error && <p className={styles.error} role="alert">{error}</p>}

                {!day.isPast && (
                  <div className={styles.actions}>
                    <button type="button" className={styles.btnPrimary} onClick={pick} disabled={picked || saving}>
                      {picked
                        ? (day.isToday ? 'Wearing this' : 'Picked')
                        : (day.isToday ? 'Wear this' : 'Pick this look')}
                    </button>
                    <button type="button" className={styles.btnOutline} onClick={style}>Restyle this day</button>
                  </div>
                )}
              </div>
            )}
          </div>
        ) : (
          <div className={styles.empty}>
            {day.isPast ? (
              <p className={styles.emptyText}>Nothing was planned for this day.</p>
            ) : (
              <>
                <p className={styles.emptyText}>
                  Nothing planned yet. PACK styles three looks from your wardrobe
                  {forecast ? (forecast.source === 'typical' ? ' for the usual weather' : ' for the forecast') : ''}{trip ? ` and your trip to ${trip.destination}` : ''}.
                </p>
                {error && <p className={styles.error} role="alert">{error}</p>}
                <button type="button" className={styles.btnPrimary} onClick={style}>Style this day</button>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  )
}
