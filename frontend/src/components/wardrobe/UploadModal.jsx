import { useState, useRef } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { useNavigate } from 'react-router-dom'
import useBulkUpload from '../../store/bulkUpload.js'
import { useWardrobe } from '../../hooks/useWardrobe.js'
import api from '../../utils/api.js'
import { toGrams, toUnit, useWeightUnit } from '../../utils/weight.js'
import styles from './UploadModal.module.css'
import { CATEGORIES, FABRICS, FORMALITIES, OCCASIONS, SEASONS, filterToList, matchOption, subcategoryHint } from '../../utils/itemFields.js'
import CustomTags from './CustomTags.jsx'
import ChoicePills from './ChoicePills.jsx'
import PhotoGuide from './PhotoGuide.jsx'
import TakePhotoButton from './TakePhotoButton.jsx'
import { IMAGE_ACCEPT, isImageFile, normalizeImages } from '../../utils/images.js'
import PhotoCrop from './PhotoCrop.jsx'
import StudioOffer from './StudioOffer.jsx'
import advice from './PhotoAdvice.module.css'

const NO_STUDIO = { status: 'idle', url: '', publicId: '', left: 3, use: true, error: '' }

export default function UploadModal({ onClose }) {
  const { uploadItem } = useWardrobe()
  const fileInputRef = useRef(null)
  const navigate = useNavigate()
  const startUploads = useBulkUpload((s) => s.startUploads)
  const [dragging, setDragging] = useState(false)

  const [imageFile, setImageFile] = useState(null)
  const [imagePreview, setImagePreview] = useState(null)
  const [preUploadedUrl, setPreUploadedUrl] = useState(null)
  // The temporary copy Claude reads; the server deletes it once the item is saved
  const [preUploadedId, setPreUploadedId] = useState(null)

  const [name, setName] = useState('')
  const [category, setCategory] = useState('')
  const [subcategory, setSubcategory] = useState('')
  const [colors, setColors] = useState([])
  const [colorInput, setColorInput] = useState('')
  const [fabric, setFabric] = useState('')
  const [formality, setFormality] = useState([])
  const [occasions, setOccasions] = useState([])
  const [season, setSeason] = useState([])
  const [notes, setNotes] = useState('')
  const unit = useWeightUnit()
  // Typed in the user's unit, saved in grams
  const [weightInput, setWeightInput] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  // What PACK saw in the photo: where the piece is, other pieces, and if it's cluttered
  const [photoInfo, setPhotoInfo] = useState(null)
  const [cropOpen, setCropOpen] = useState(false)
  // The studio shot, made before saving so they see it first: up to 3 regenerations
  const [studio, setStudio] = useState(NO_STUDIO)
  const [studioSession, setStudioSession] = useState('')

  // AI autofill state
  const [analysing, setAnalysing] = useState(false)
  const [hasAnalysed, setHasAnalysed] = useState(false)
  const [aiFilledFields, setAiFilledFields] = useState(new Set())

  function clearAiField(fieldName) {
    setAiFilledFields((prev) => {
      const next = new Set(prev)
      next.delete(fieldName)
      return next
    })
  }

  // One photo keeps this form. Several go to the bulk review screen, which reads them all at once.
  async function handleFiles(fileList) {
    const picked = [...(fileList || [])].filter(isImageFile)
    if (picked.length === 0) return
    // Several go to bulk review, which converts iPhone photos itself
    const files = picked.length > 1 ? picked : await normalizeImages(picked)
    if (files.length === 0) return
    if (files.length > 1) {
      startUploads(files)
      onClose()
      navigate('/wardrobe/review')
      return
    }
    handleSingleImage(files[0])
  }

  function handleDrop(e) {
    e.preventDefault()
    setDragging(false)
    handleFiles(e.dataTransfer.files)
  }

  function showPhoto(file) {
    setImageFile(file)
    const reader = new FileReader()
    reader.onload = (ev) => setImagePreview(ev.target.result)
    reader.readAsDataURL(file)
  }

  // The copy PACK reads and saves from
  async function preUpload(file) {
    const fd = new FormData()
    fd.append('image', file)
    const { data } = await api.post('/api/v1/uploads/image', fd, {
      headers: { 'Content-Type': 'multipart/form-data' },
    })
    setPreUploadedUrl(data.data.url)
    setPreUploadedId(data.data.public_id)
    return data.data.url
  }

  // Cropped: the cropped photo is the one saved. The details already filled in stay.
  async function applyCrop(file, box) {
    setCropOpen(false)
    if (box.join() === '0,0,1,1') return
    showPhoto(file)
    setPreUploadedUrl(null)
    setPreUploadedId(null)
    setPhotoInfo((p) => (p ? { ...p, badly_cropped: false, box: null } : p))
    try {
      await preUpload(file)
    } catch {
      // Falls back to sending the cropped file itself on save
    }
  }

  async function makeStudioShot() {
    if (!preUploadedUrl || !preUploadedId) return
    setStudio((st) => ({ ...st, status: 'making', error: '' }))
    try {
      const { data } = await api.post('/api/v1/wardrobe/studio-preview', {
        session: studioSession, image_url: preUploadedUrl, public_id: preUploadedId,
        name, category, color: colors, fabric,
      })
      const shot = data.data
      setStudio({ status: 'ready', url: shot.url, publicId: shot.public_id, left: shot.regenerations_left, use: true, error: '' })
    } catch (err) {
      setStudio((st) => ({
        ...st,
        status: st.url ? 'ready' : 'error',
        error: err.response?.data?.detail || "The studio shot didn't come through. Try again in a minute.",
      }))
    }
  }

  // Several pieces in one photo: bulk review cuts it into one item per piece
  function addPiecesSeparately() {
    startUploads([imageFile])
    onClose()
    navigate('/wardrobe/review')
  }

  async function handleSingleImage(file) {
    showPhoto(file)
    setPhotoInfo(null)
    setStudio(NO_STUDIO)
    setStudioSession(crypto.randomUUID())

    // Pre-upload to Cloudinary so we have a URL for Claude Vision
    try {
      const url = await preUpload(file)

      // Read once for each photo chosen (a crop keeps what was read)
      {
        setAnalysing(true)
        try {
          const res = await api.post('/api/v1/wardrobe/analyse-image', { image_url: url })
          const result = res.data.data || {}
          applyAnalysis(result)
        } catch (err) {
          // Usually silent: the user fills it in by hand. A monthly limit gets said out loud.
          if (err.response?.status === 429) setError(err.response.data.detail)
        } finally {
          setAnalysing(false)
        }
      }
    } catch {
      // Pre-upload failed — fall back to file upload on submit
    }
  }

  function applyAnalysis(result) {
    const filled = new Set()
    setPhotoInfo({
      box: Array.isArray(result.box) && result.box.length === 4 ? result.box : null,
      pieces: Array.isArray(result.pieces) ? result.pieces.filter((p) => p?.name) : [],
      cluttered: !!result.cluttered,
      badly_cropped: !!result.badly_cropped,
    })

    if (result.name) { setName(result.name); filled.add('name') }

    const cat = matchOption(result.category, CATEGORIES)
    if (cat) { setCategory(cat); filled.add('category') }

    if (result.subcategory) { setSubcategory(result.subcategory); filled.add('subcategory') }

    if (Array.isArray(result.color) && result.color.length > 0) {
      setColors(result.color.map((c) => c.toLowerCase().trim()))
      filled.add('colors')
    }

    // A preset fabric when it is one, otherwise the fabric as the reader named it
    const named = String(result.fabric || '').trim().toLowerCase()
    const fab = matchOption(result.fabric, FABRICS) || (['', 'other', 'unknown', 'none'].includes(named) ? '' : named)
    if (fab) { setFabric(fab); filled.add('fabric') }

    const formalityFilled = filterToList(result.formality, FORMALITIES)
    if (formalityFilled.length > 0) { setFormality(formalityFilled); filled.add('formality') }

    const occasionsFilled = filterToList(result.occasions, OCCASIONS)
    if (occasionsFilled.length > 0) { setOccasions(occasionsFilled); filled.add('occasions') }

    const seasonFilled = filterToList(result.season, SEASONS)
    if (seasonFilled.length > 0) { setSeason(seasonFilled); filled.add('season') }

    if (result.weight_grams && typeof result.weight_grams === 'number') {
      setWeightInput(String(toUnit(result.weight_grams, unit)))
      filled.add('weightGrams')
    }

    if (result.notes) { setNotes(result.notes); filled.add('notes') }

    setAiFilledFields(filled)
    setHasAnalysed(true)
  }

  function handleColorKeyDown(e) {
    if (e.key === 'Enter' && colorInput.trim()) {
      e.preventDefault()
      const val = colorInput.trim().toLowerCase()
      if (!colors.includes(val)) setColors([...colors, val])
      setColorInput('')
      clearAiField('colors')
    }
  }

  function removeColor(c) {
    setColors(colors.filter((x) => x !== c))
    clearAiField('colors')
  }

  function toggleFormality(f) {
    setFormality((prev) =>
      prev.includes(f) ? prev.filter((x) => x !== f) : [...prev, f]
    )
    clearAiField('formality')
  }

  function toggleOccasion(occ) {
    setOccasions((prev) =>
      prev.includes(occ) ? prev.filter((o) => o !== occ) : [...prev, occ]
    )
    clearAiField('occasions')
  }

  function toggleSeason(s) {
    setSeason((prev) =>
      prev.includes(s) ? prev.filter((x) => x !== s) : [...prev, s]
    )
    clearAiField('season')
  }

  async function handleSubmit(e) {
    e.preventDefault()
    if (!imageFile && !preUploadedUrl) { setError('Add a photo to continue.'); return }
    if (!name.trim()) { setError('Give this item a name.'); return }
    if (!category) { setError('Select a category.'); return }
    if (colors.length === 0) { setError('Add at least one color.'); return }
    if (!fabric) { setError('Select a fabric.'); return }
    if (formality.length === 0) { setError('Select at least one formality level.'); return }
    if (occasions.length === 0) { setError('Select at least one occasion.'); return }
    if (season.length === 0) { setError('Select at least one season.'); return }

    setLoading(true)
    setError('')
    try {
      const fd = new FormData()
      fd.append('name', name.trim())
      fd.append('category', category)
      fd.append('subcategory', subcategory.trim())
      fd.append('color', JSON.stringify(colors))
      fd.append('fabric', fabric)
      fd.append('formality', JSON.stringify(formality))
      fd.append('occasions', JSON.stringify(occasions))
      fd.append('season', JSON.stringify(season))
      fd.append('notes', notes.trim())
      fd.append('weight_grams', String(toGrams(weightInput, unit) || 300))

      // If image was pre-uploaded for analysis, pass the URL.
      // Backend re-runs it through upload_wardrobe_item so background removal
      // and proper folder/naming are always applied.
      if (preUploadedUrl) {
        fd.append('image_url', preUploadedUrl)
        if (preUploadedId) fd.append('temp_public_id', preUploadedId)
      } else {
        fd.append('image', imageFile)
      }

      // The studio shot they chose is saved as the photo; theirs is kept to go back to
      if (studio.status === 'ready' && studio.use) {
        fd.append('studio_url', studio.url)
        fd.append('studio_public_id', studio.publicId)
        fd.append('studio_session', studioSession)
      }
      await uploadItem(fd)
      onClose()
    } catch (err) {
      setError(
        [403, 429].includes(err.response?.status)
          ? err.response.data.detail
          : 'Upload failed. Check your connection and try again.'
      )
    } finally {
      setLoading(false)
    }
  }

  // Helper: label with optional AI dot
  function AiLabel({ fieldName, children }) {
    return (
      <label className={styles.label}>
        {children}
        {aiFilledFields.has(fieldName) && (
          <span className={styles.aiDot} title="Filled in by PACK. Edit to change it.">✦</span>
        )}
      </label>
    )
  }

  return (
    <AnimatePresence>
      <div className={styles.overlay} onClick={onClose}>
        <motion.div
          className={styles.card}
          onClick={(e) => e.stopPropagation()}
          initial={{ opacity: 0, scale: 0.97 }}
          animate={{ opacity: 1, scale: 1 }}
          exit={{ opacity: 0, scale: 0.97 }}
          transition={{ duration: 0.2, ease: 'easeOut' }}
        >
          <p className={styles.title}>Add to Wardrobe</p>

          <form onSubmit={handleSubmit} noValidate>
            <div
              className={`${styles.imageUpload} ${dragging ? styles.imageUploadDragging : ''}`}
              onClick={() => fileInputRef.current?.click()}
              onDragOver={(e) => { e.preventDefault(); setDragging(true) }}
              onDragLeave={() => setDragging(false)}
              onDrop={handleDrop}
            >
              {imagePreview && studio.status === 'ready' && studio.use ? (
                <img src={studio.url} alt="Studio shot of your piece" className={styles.imagePreview} />
              ) : imagePreview ? (
                <img src={imagePreview} alt="Preview" className={styles.imagePreview} />
              ) : (
                <span className={styles.imageUploadLabel}>
                  Drop photos or click to choose
                  <span className={styles.imageUploadHint}>Choose several to add them all at once</span>
                </span>
              )}
            </div>
            {!imagePreview && (
              <div className={styles.cameraRow}>
                <TakePhotoButton className={styles.cameraBtn} onFiles={handleFiles} />
              </div>
            )}
            {!imagePreview && (
              <div className={styles.photoGuide}>
                <PhotoGuide compact />
              </div>
            )}
            {analysing && (
              <p className={styles.analysingText}>Analysing item...</p>
            )}

            {imagePreview && (
              <div className={advice.photoTools}>
                <button type="button" className={advice.toolBtn} onClick={() => setCropOpen(true)}>
                  Crop photo
                </button>
                <button type="button" className={advice.toolBtn} onClick={() => fileInputRef.current?.click()}>
                  Choose another
                </button>
              </div>
            )}

            {/* A whole outfit in one photo: offer to add each piece as its own item */}
            {photoInfo?.pieces?.length > 1 && (
              <div className={advice.photoAdvice}>
                <p className={advice.photoAdviceText}>
                  PACK found {photoInfo.pieces.length} pieces in this photo:{' '}
                  {photoInfo.pieces.map((p) => p.name.toLowerCase()).join(', ')}. Add each one as its own item?
                </p>
                <button type="button" className={advice.adviceBtn} onClick={addPiecesSeparately}>
                  Add all {photoInfo.pieces.length} separately
                </button>
              </div>
            )}

            {/* Cluttered or badly cropped: offer a studio shot, made now so they see it first */}
            {photoInfo && (photoInfo.cluttered || photoInfo.badly_cropped || studio.status !== 'idle') && (
              <StudioOffer
                reason={photoInfo.cluttered ? 'cluttered' : 'cropped'}
                status={studio.status}
                use={studio.use}
                left={studio.left}
                error={studio.error}
                canMake={!!preUploadedUrl}
                onMake={makeStudioShot}
                onChoose={(use) => setStudio((st) => ({ ...st, use }))}
              />
            )}
            <input
              ref={fileInputRef}
              type="file"
              accept={IMAGE_ACCEPT}
              multiple
              className={styles.fileInput}
              onChange={(e) => handleFiles(e.target.files)}
            />

            <div className={`${styles.fields} ${analysing ? styles.fieldsAnalysing : ''}`}>
              <div className={styles.field}>
                <AiLabel fieldName="name">Name</AiLabel>
                <input
                  className={styles.input}
                  type="text"
                  value={name}
                  onChange={(e) => { setName(e.target.value); clearAiField('name') }}
                  placeholder="White linen shirt"
                />
              </div>

              <div className={styles.field}>
                <span id="upload-category-label"><AiLabel fieldName="category">Category</AiLabel></span>
                <ChoicePills
                  options={CATEGORIES}
                  value={category}
                  onChange={(c) => { setCategory(c); clearAiField('category') }}
                  labelledBy="upload-category-label"
                />
              </div>

              <div className={styles.row}>
                <div className={styles.field}>
                  <AiLabel fieldName="subcategory">Subcategory</AiLabel>
                  <input
                    className={styles.input}
                    type="text"
                    value={subcategory}
                    onChange={(e) => { setSubcategory(e.target.value); clearAiField('subcategory') }}
                    placeholder={subcategoryHint(category)}
                  />
                </div>
              </div>

              <div className={styles.field}>
                <AiLabel fieldName="colors">Color(s)</AiLabel>
                <div
                  className={styles.tagInputWrap}
                  onClick={() => document.getElementById('color-input')?.focus()}
                >
                  {colors.map((c) => (
                    <span key={c} className={styles.tag}>
                      {c}
                      <button
                        type="button"
                        className={styles.tagRemove}
                        onClick={() => removeColor(c)}
                      >
                        ×
                      </button>
                    </span>
                  ))}
                  <input
                    id="color-input"
                    className={styles.tagInput}
                    value={colorInput}
                    onChange={(e) => setColorInput(e.target.value)}
                    onKeyDown={handleColorKeyDown}
                    placeholder={colors.length === 0 ? 'Type a color, press Enter' : ''}
                  />
                </div>
              </div>

              <div className={styles.field}>
                <span id="upload-fabric-label"><AiLabel fieldName="fabric">Fabric</AiLabel></span>
                <ChoicePills
                  options={FABRICS}
                  value={fabric}
                  onChange={(f) => { setFabric(f); clearAiField('fabric') }}
                  labelledBy="upload-fabric-label" customPlaceholder="Add your own, e.g. cashmere" customLabel="Add your own fabric"
                />
              </div>

              <div className={styles.field}>
                <AiLabel fieldName="formality">Formality <span className={styles.req}>*</span></AiLabel>
                <div className={styles.pillGroup}>
                  {FORMALITIES.map((f) => (
                    <button
                      key={f}
                      type="button"
                      className={`${styles.pill} ${formality.includes(f) ? styles.pillActive : ''}`}
                      onClick={() => toggleFormality(f)}
                    >
                      {f}
                    </button>
                  ))}
                </div>
                <CustomTags values={formality} onChange={(f) => { setFormality(f); clearAiField('formality') }} presets={FORMALITIES} placeholder="Add your own, e.g. festive" label="Add your own formality" />
              </div>

              <div className={styles.field}>
                <AiLabel fieldName="occasions">Occasions</AiLabel>
                <div className={styles.pillGroup}>
                  {OCCASIONS.map((occ) => (
                    <button
                      key={occ}
                      type="button"
                      className={`${styles.pill} ${occasions.includes(occ) ? styles.pillActive : ''}`}
                      onClick={() => toggleOccasion(occ)}
                    >
                      {occ}
                    </button>
                  ))}
                </div>
                <CustomTags values={occasions} onChange={setOccasions} presets={OCCASIONS} prefix="other:" placeholder="Add your own, e.g. mehndi" label="Add your own occasion" />
              </div>

              <div className={styles.field}>
                <AiLabel fieldName="season">Season</AiLabel>
                <div className={styles.pillGroup}>
                  {SEASONS.map((s) => (
                    <button
                      key={s}
                      type="button"
                      className={`${styles.pill} ${season.includes(s) ? styles.pillActive : ''}`}
                      onClick={() => toggleSeason(s)}
                    >
                      {s}
                    </button>
                  ))}
                </div>
              </div>

              <div className={styles.field}>
                <AiLabel fieldName="notes">Notes</AiLabel>
                <textarea
                  className={styles.textarea}
                  value={notes}
                  onChange={(e) => { setNotes(e.target.value); clearAiField('notes') }}
                  placeholder="How you style it, what it pairs with..."
                />
              </div>

              <div className={styles.field}>
                <AiLabel fieldName="weightGrams">Weight ({unit})</AiLabel>
                <input
                  className={styles.input}
                  type="number"
                  min="0"
                  step="0.01"
                  inputMode="decimal"
                  value={weightInput}
                  onChange={(e) => { setWeightInput(e.target.value); clearAiField('weightGrams') }}
                  placeholder={String(toUnit(300, unit))}
                />
              </div>
            </div>

            {aiFilledFields.size > 0 && !analysing && (
              <p className={styles.aiBanner}>
                <span className={styles.aiBannerIcon}>✦</span>
                PACK filled these in. Check them before saving.
              </p>
            )}

            {error && <p className={styles.error}>{error}</p>}

            <div className={styles.actions}>
              <button type="button" className={styles.btnSecondary} onClick={onClose}>
                Cancel
              </button>
              <button type="submit" className={styles.btnPrimary} disabled={loading || analysing}>
                {loading ? 'Adding...' : 'Add Item'}
              </button>
            </div>
          </form>
        </motion.div>
      </div>
      {cropOpen && imagePreview && (
        <PhotoCrop
          key="crop"
          src={imagePreview}
          initialBox={photoInfo?.box}
          onDone={applyCrop}
          onCancel={() => setCropOpen(false)}
        />
      )}
    </AnimatePresence>
  )
}
