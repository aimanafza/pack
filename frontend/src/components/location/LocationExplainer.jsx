import { useEffect, useRef } from 'react'
import { createPortal } from 'react-dom'
import { useLocationAsk } from '../../utils/location.js'
import styles from './LocationExplainer.module.css'

// Shown before the browser asks for location, so the member knows why PACK wants it
export default function LocationExplainer() {
  const { open, answer } = useLocationAsk()
  const shareRef = useRef(null)

  useEffect(() => {
    if (!open) return undefined
    shareRef.current?.focus()
    const onKey = (e) => { if (e.key === 'Escape') answer(false) }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, answer])

  if (!open) return null
  return createPortal(
    <>
      <div className={styles.backdrop} onClick={() => answer(false)} />
      <div className={styles.sheet} role="dialog" aria-modal="true" aria-labelledby="location-why">
        <p className={styles.eyebrow}>Your location</p>
        <h2 className={styles.title} id="location-why">Dressed for the weather where you are</h2>
        <p className={styles.body}>
          PACK uses your location only to check the weather, so each look suits the day: a
          warmer layer when it turns cold, shoes that handle the rain. It isn&apos;t shared with
          anyone.
        </p>
        <p className={styles.body}>You can always turn your location on or off in Settings.</p>
        <p className={styles.body}>Your browser asks next. Without it, PACK styles you for a typical day this time of year.</p>
        <div className={styles.actions}>
          <button ref={shareRef} type="button" className={styles.primary} onClick={() => answer(true)}>
            Share my location
          </button>
          <button type="button" className={styles.quiet} onClick={() => answer(false)}>
            Not now
          </button>
        </div>
      </div>
    </>,
    document.body,
  )
}
