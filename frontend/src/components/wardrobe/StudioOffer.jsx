import styles from './PhotoAdvice.module.css'

// Why PACK suggests a studio shot for a photo
export const STUDIO_REASONS = {
  worn: 'This piece was cut from a photo of your outfit. PACK can make a clean studio shot of it on its own.',
  cluttered: 'The background is busy. PACK can turn this into a clean studio shot of the piece.',
  cropped: 'Part of the piece looks cut off or small in the frame. Crop it, or let PACK make a studio shot.',
}

// The studio shot offer: made right away so the member sees it before saving, then
// they pick it or their own photo, with up to 3 regenerations per piece.
export default function StudioOffer({ reason, status, use, left, error, canMake = true, onMake, onChoose }) {
  return (
    <div className={styles.photoAdvice} aria-live="polite">
      {status === 'ready' ? (
        <>
          <p className={styles.photoAdviceText}>Which photo should this piece keep?</p>
          <div className={styles.photoChoice} role="radiogroup" aria-label="Photo to keep">
            {[{ value: true, label: 'Studio shot' }, { value: false, label: 'My photo' }].map((o) => (
              <button
                key={o.label}
                type="button"
                role="radio"
                aria-checked={use === o.value}
                className={`${styles.choiceBtn} ${use === o.value ? styles.choiceBtnOn : ''}`}
                onClick={() => onChoose(o.value)}
              >
                {o.label}
              </button>
            ))}
          </div>
          {left > 0 ? (
            <button type="button" className={styles.adviceBtn} onClick={onMake}>
              Regenerate · {left} left
            </button>
          ) : (
            <p className={styles.photoAdviceNote}>No regenerations left for this piece.</p>
          )}
        </>
      ) : status === 'making' ? (
        <p className={`${styles.photoAdviceText} ${styles.making}`}>
          PACK is setting up the studio. This takes about half a minute.
        </p>
      ) : (
        <>
          <p className={styles.photoAdviceText}>{STUDIO_REASONS[reason] || STUDIO_REASONS.cluttered}</p>
          <button type="button" className={styles.adviceBtn} onClick={onMake} disabled={!canMake}>
            Make a studio shot
          </button>
        </>
      )}
      {error && <p className={styles.photoAdviceError} role="alert">{error}</p>}
    </div>
  )
}
