import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import ItemFieldsForm from './ItemFieldsForm.jsx'
import { missingField } from '../../utils/itemFields.js'
import { toGrams, toUnit, useWeightUnit } from '../../utils/weight.js'
import formStyles from './UploadModal.module.css'
import styles from './BulkUpload.module.css'
import advice from './PhotoAdvice.module.css'
import PhotoCrop from './PhotoCrop.jsx'
import StudioOffer from './StudioOffer.jsx'
import useBulkUpload, { photoOf } from '../../store/bulkUpload.js'

// Editable copy of a draft's fields, with weight as text in the user's unit
function toEditable(fields, unit) {
  return {
    ...fields,
    color: fields.color || [],
    formality: fields.formality || [],
    occasions: fields.occasions || [],
    season: fields.season || [],
    weightInput: fields.weight_grams ? String(toUnit(fields.weight_grams, unit)) : '',
  }
}

function fromEditable(value, unit) {
  const { weightInput, ...fields } = value
  return { ...fields, name: fields.name.trim(), weight_grams: toGrams(weightInput, unit) || 0 }
}

// Review one bulk-upload photo: the add-item form's fields, saved back to its draft.
export default function BulkItemEditor({ item, position, total, onSave, onRemove, onClose, hasNext }) {
  const unit = useWeightUnit()
  const [value, setValue] = useState(() => toEditable(item.fields, unit))
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [cropOpen, setCropOpen] = useState(false)
  const [cropping, setCropping] = useState(false)
  const [studioMaking, setStudioMaking] = useState(false)
  const [photoError, setPhotoError] = useState('')
  const makeStudioShot = useBulkUpload((s) => s.makeStudioShot)
  const chooseStudio = useBulkUpload((s) => s.chooseStudio)
  const cropPhoto = useBulkUpload((s) => s.cropPhoto)
  const cardRef = useRef(null)
  // Escape closes the crop screen first, not the whole editor
  const cropOpenRef = useRef(false)
  cropOpenRef.current = cropOpen
  // The page re-renders while it polls; reading onClose through a ref keeps this setup
  // to one run, so focus isn't pulled out of a field mid-typing
  const onCloseRef = useRef(onClose)
  onCloseRef.current = onClose

  useEffect(() => {
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    function handleKey(e) {
      if (e.key === 'Escape' && !cropOpenRef.current) onCloseRef.current()
    }
    window.addEventListener('keydown', handleKey)
    cardRef.current?.focus()
    return () => {
      window.removeEventListener('keydown', handleKey)
      document.body.style.overflow = previousOverflow
    }
  }, [])

  async function save(goNext) {
    setSaving(true)
    setError('')
    try {
      await onSave(fromEditable(value, unit), goNext)
    } catch (err) {
      setError(err.response?.data?.detail || "That didn't save. Check your connection and try again.")
      setSaving(false)
    }
  }

  const missing = missingField(value)
  // Their own photo (what the crop works on), never the studio shot
  const ownPhoto = photoOf({ ...item, use_studio: false })
  const studioStatus = studioMaking ? 'making' : item.studio_url ? 'ready' : 'idle'

  async function studio() {
    setStudioMaking(true)
    setPhotoError('')
    try {
      await makeStudioShot(item.key)
    } catch (err) {
      setPhotoError(err.response?.data?.detail || "The studio shot didn't come through. Try again in a minute.")
    }
    setStudioMaking(false)
  }

  async function choose(use) {
    setPhotoError('')
    try {
      await chooseStudio(item.key, use)
    } catch (err) {
      setPhotoError(err.response?.data?.detail || "That didn't save. Check your connection and try again.")
    }
  }

  async function applyCrop(file, box) {
    setCropOpen(false)
    if (box.join() === '0,0,1,1') return
    setCropping(true)
    setPhotoError('')
    try {
      await cropPhoto(item.key, file)
    } catch (err) {
      setPhotoError(err.response?.data?.detail || "The crop didn't save. Try again in a moment.")
    }
    setCropping(false)
  }

  return createPortal(
    <div className={formStyles.overlay} onClick={onClose}>
      <div
        className={`${formStyles.card} ${styles.editorCard}`}
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-labelledby="bulk-editor-title"
        tabIndex={-1}
        ref={cardRef}
      >
        <p className={styles.editorCount}>{position} of {total}</p>
        <p id="bulk-editor-title" className={formStyles.title}>Check the details</p>

        {item.split_from && <p className={styles.editorFrom}>From your outfit photo</p>}
        <div className={`${styles.editorPhoto} ${cropping ? styles.photoBusy : ''}`}>
          <img
            src={photoOf(item)}
            alt={item.use_studio && item.studio_url ? `Studio shot of ${value.name || 'your piece'}` : value.name || 'Your photo'}
          />
        </div>

        <div className={advice.photoTools}>
          <button type="button" className={advice.toolBtn} onClick={() => setCropOpen(true)} disabled={cropping || studioMaking}>
            {cropping ? 'Cropping...' : 'Crop photo'}
          </button>
        </div>

        {(item.photo_advice || item.studio_url) && (
          <StudioOffer
            reason={item.photo_advice}
            status={studioStatus}
            use={item.use_studio}
            left={item.studio_left}
            error={photoError}
            canMake={!cropping}
            onMake={studio}
            onChoose={choose}
          />
        )}
        {photoError && !(item.photo_advice || item.studio_url) && <p className={formStyles.error}>{photoError}</p>}

        {item.status === 'failed' && (
          <p className={styles.editorNote}>{item.error || "We couldn't read this photo. Fill in the details yourself."}</p>
        )}

        <ItemFieldsForm value={value} onChange={setValue} unit={unit} />

        {missing && <p className={styles.editorMissing}>{missing}</p>}
        {error && <p className={formStyles.error}>{error}</p>}

        <div className={styles.editorActions}>
          <button type="button" className={styles.btnRemove} onClick={onRemove} disabled={saving}>
            Remove photo
          </button>
          <div className={styles.editorButtons}>
            <button
              type="button"
              className={hasNext ? formStyles.btnSecondary : formStyles.btnPrimary}
              onClick={() => save(false)}
              disabled={saving}
            >
              {saving && !hasNext ? 'Saving...' : 'Save changes'}
            </button>
            {hasNext && (
              <button type="button" className={formStyles.btnPrimary} onClick={() => save(true)} disabled={saving}>
                {saving ? 'Saving...' : 'Save & next'}
              </button>
            )}
          </div>
        </div>
      </div>
      {cropOpen && (
        <div onClick={(e) => e.stopPropagation()}>
          <PhotoCrop
            src={ownPhoto}
            initialBox={item.cropped ? null : item.box}
            onDone={applyCrop}
            onCancel={() => setCropOpen(false)}
          />
        </div>
      )}
    </div>,
    document.body
  )
}
