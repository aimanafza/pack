import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import useBulkUpload, { EDITABLE, IN_PROGRESS, photoOf, summarise } from '../store/bulkUpload.js'
import { missingField, missingLabel, capitalise } from '../utils/itemFields.js'
import { formatWeight, useWeightUnit } from '../utils/weight.js'
import BulkItemEditor from '../components/wardrobe/BulkItemEditor.jsx'
import ConfirmModal from '../components/ui/ConfirmModal.jsx'
import styles from '../components/wardrobe/BulkUpload.module.css'
import BackLink from '../components/ui/BackLink.jsx'
import TakePhotoButton from '../components/wardrobe/TakePhotoButton.jsx'
import { IMAGE_ACCEPT } from '../utils/images.js'
import DropPhotosAnywhere from '../components/wardrobe/DropPhotosAnywhere.jsx'

const plural = (n, word) => `${n} ${n === 1 ? word : `${word}s`}`

function statusLabel(item) {
  if (item.status === 'uploading') return 'Uploading'
  if (item.status === 'queued' || item.status === 'reading') return 'Reading'
  if (item.status === 'upload_failed') return 'Upload failed'
  if (item.status === 'failed') return 'Fill in details'
  if (item.status === 'saving') return 'Adding'
  if (item.status === 'save_failed') return 'Not added'
  return missingLabel(item.fields)
}

// The review screen. Uploads run in the bulk upload store, so this page can be left
// and reopened at any point without losing progress.
export default function BulkUploadPage() {
  const unit = useWeightUnit()
  const items = useBulkUpload((s) => s.items)
  const loaded = useBulkUpload((s) => s.loaded)
  const notice = useBulkUpload((s) => s.notice)
  const refresh = useBulkUpload((s) => s.refresh)
  const startUploads = useBulkUpload((s) => s.startUploads)
  const retryUpload = useBulkUpload((s) => s.retryUpload)
  const removeItem = useBulkUpload((s) => s.removeItem)
  const removeItems = useBulkUpload((s) => s.removeItems)
  const saveFields = useBulkUpload((s) => s.saveFields)
  const addToWardrobe = useBulkUpload((s) => s.addToWardrobe)
  const adding = useBulkUpload((s) => s.adding)
  const addedAt = useBulkUpload((s) => s.addedAt)
  const navigate = useNavigate()
  const openedAt = useRef(Date.now())
  const [editingKey, setEditingKey] = useState(null)
  // The photo waiting on "Remove this photo?"
  const [confirmRemove, setConfirmRemove] = useState(null)
  // Select: tap cards to choose several, then remove or add just those
  const [selecting, setSelecting] = useState(false)
  const [selected, setSelected] = useState([])
  const [confirmRemoveMany, setConfirmRemoveMany] = useState(false)
  const fileInputRef = useRef(null)
  // Opened from onboarding: offer the way back to the next step instead of the wardrobe
  const [searchParams] = useSearchParams()
  const fromOnboarding = searchParams.get('from') === 'onboarding'

  // Pick up drafts from earlier visits (and anything finished while the user was away)
  useEffect(() => {
    refresh()
  }, [refresh])

  async function handleRemove(item) {
    if (editingKey === item.key) setEditingKey(null)
    await removeItem(item.key)
  }

  // Most recent uploads first
  const ordered = useMemo(() => [...items].sort((a, b) => (b.sortTime || 0) - (a.sortTime || 0)), [items])
  const editable = ordered.filter((i) => EDITABLE.includes(i.status))
  const editingIndex = editable.findIndex((i) => i.key === editingKey)
  const editing = editingIndex >= 0 ? editable[editingIndex] : null

  async function saveEdits(fields, goNext) {
    await saveFields(editing.key, fields)
    setEditingKey(goNext && editable[editingIndex + 1] ? editable[editingIndex + 1].key : null)
  }

  const counts = useMemo(() => summarise(items), [items])
  // Chosen cards still on screen, and how many of them are ready to add
  const chosen = items.filter((i) => selected.includes(i.key))
  const chosenReady = chosen.filter((i) => EDITABLE.includes(i.status) && !missingField(i.fields))
  const chosenRemovable = chosen.filter((i) => !['saving', 'uploading'].includes(i.status))

  function toggleSelected(key) {
    setSelected((c) => (c.includes(key) ? c.filter((k) => k !== key) : [...c, key]))
  }

  function stopSelecting() {
    setSelecting(false)
    setSelected([])
  }

  async function addChosen() {
    await addToWardrobe(chosenReady.map((i) => i.key))
    stopSelecting()
  }
  const needsDetails = counts.read - counts.complete

  // From onboarding: once their pieces are in and nothing else is waiting, take them
  // straight back to the next step instead of leaving them here
  useEffect(() => {
    if (!fromOnboarding || adding || !addedAt || addedAt < openedAt.current) return
    if (counts.total === 0 || (counts.inProgress === 0 && counts.read === 0)) {
      navigate('/onboarding?step=wardrobe', { replace: true })
    }
  }, [fromOnboarding, adding, addedAt, counts.total, counts.inProgress, counts.read, navigate])

  if (!loaded) {
    return (
      <div className={styles.loading}>
        <p className={styles.loadingText}>Opening your uploads...</p>
      </div>
    )
  }

  return (
    <div className={styles.page}>
      <DropPhotosAnywhere />
      {fromOnboarding ? (
        <BackLink to="/onboarding?step=wardrobe" className={styles.backLink}>Getting started</BackLink>
      ) : (
        <BackLink to="/wardrobe" className={styles.backLink}>Wardrobe</BackLink>
      )}
      <header className={styles.header}>
        <div>
          <p className={styles.pageLabel}>New pieces</p>
          <h1 className={styles.headline}>Review your uploads</h1>
        </div>
        <div className={styles.headerActions}>
          <button className={styles.btnOutline} type="button" onClick={() => fileInputRef.current?.click()}>
            Add photos
          </button>
          <TakePhotoButton className={styles.btnOutline} onFiles={startUploads} />
          {counts.total > 1 && (
            <button
              className={selecting ? styles.btnPrimary : styles.btnOutline}
              type="button"
              onClick={() => (selecting ? stopSelecting() : setSelecting(true))}
              aria-pressed={selecting}
            >
              {selecting ? 'Done' : 'Select'}
            </button>
          )}
          {fromOnboarding && (
            <Link to="/onboarding?step=wardrobe" className={styles.btnPrimary}>Back to setting up</Link>
          )}
        </div>
        <input
          ref={fileInputRef}
          type="file"
          accept={IMAGE_ACCEPT}
          multiple
          className={styles.fileInput}
          onChange={(e) => { startUploads(e.target.files); e.target.value = '' }}
        />
      </header>

      {counts.total > 0 && (
        <div className={styles.progress} aria-live="polite">
          <p className={styles.progressText}>
            {adding
              ? `Adding to your wardrobe. ${adding.added} of ${adding.total} added.`
              : counts.inProgress > 0
                ? `Reading your photos. ${counts.read} of ${counts.total} ready.`
                : counts.read === 0 && counts.failedUploads > 0
                  ? `${plural(counts.failedUploads, 'photo')} didn't upload. Check your connection, then tap Retry upload.`
                  : counts.failedUploads > 0
                    ? `${plural(counts.read, 'piece')} read. ${plural(counts.failedUploads, 'photo')} didn't upload, so retry ${counts.failedUploads === 1 ? 'it' : 'them'} below.`
                    : `All ${plural(counts.read, 'piece')} read. Tap one to check its details.`}
          </p>
          <div className={styles.progressTrack} aria-hidden="true">
            <span
              className={styles.progressFill}
              style={{ width: `${adding ? (adding.added / adding.total) * 100 : (counts.read / counts.total) * 100}%` }}
            />
          </div>
        </div>
      )}

      {notice && <p className={styles.notice} role="status">{notice}</p>}

      {counts.total === 0 ? (
        <div className={styles.empty}>
          <p className={styles.emptyText}>Nothing waiting for review.</p>
          <p className={styles.emptySub}>Choose a few photos and PACK will fill in the details for each piece.</p>
          <div className={styles.emptyActions}>
            <button className={styles.btnPrimary} type="button" onClick={() => fileInputRef.current?.click()}>
              Choose photos
            </button>
            <Link to="/wardrobe" className={styles.btnOutline}>Back to wardrobe</Link>
          </div>
        </div>
      ) : (
        <div className={styles.grid}>
          {ordered.map((item) => {
            const label = statusLabel(item)
            const canEdit = EDITABLE.includes(item.status)
            const busy = IN_PROGRESS.includes(item.status)
            const isChosen = selected.includes(item.key)
            const canChoose = selecting && !['saving', 'uploading'].includes(item.status)
            const open = () => (canChoose ? toggleSelected(item.key) : canEdit && !selecting && setEditingKey(item.key))
            return (
              <div key={item.key} className={`${styles.card} ${isChosen ? styles.cardChosen : ''}`}>
                <div
                  className={`${styles.photo} ${busy ? styles.photoBusy : ''} ${canEdit || canChoose ? styles.photoEditable : ''}`}
                  role={canEdit || canChoose ? 'button' : undefined}
                  tabIndex={canEdit || canChoose ? 0 : undefined}
                  aria-pressed={selecting ? isChosen : undefined}
                  aria-label={selecting
                    ? `${isChosen ? 'Unselect' : 'Select'} ${item.fields.name || 'this photo'}`
                    : canEdit ? `Edit ${item.fields.name || 'this piece'}` : undefined}
                  onClick={open}
                  onKeyDown={(e) => (e.key === 'Enter' || (selecting && e.key === ' ')) && (e.preventDefault(), open())}
                >
                  {isChosen && <span className={styles.chosenTick} aria-hidden="true">✓</span>}
                  {photoOf(item) && <img src={photoOf(item)} alt="" loading="lazy" />}
                  {label && (
                    <span className={`${styles.status} ${busy ? styles.statusBusy : ''} ${!busy ? styles.statusAttention : ''}`}>
                      {label}
                    </span>
                  )}
                  {!busy && !selecting && (
                    <button
                      type="button"
                      className={styles.remove}
                      onClick={(e) => { e.stopPropagation(); setConfirmRemove(item) }}
                      aria-label={`Remove ${item.fields.name || 'this photo'}`}
                    >
                      <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true">
                        <path d="M1 1l8 8M9 1l-8 8" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" />
                      </svg>
                    </button>
                  )}
                </div>
                <div className={styles.meta}>
                  <p className={styles.name}>{busy ? ' ' : item.fields.name || 'Untitled piece'}</p>
                  {!busy && (item.split_from || (item.photo_advice && !item.use_studio)) && (
                    <p className={styles.from}>
                      {item.split_from ? 'From your outfit photo' : 'Studio shot suggested'}
                    </p>
                  )}
                  <div className={styles.metaRow}>
                    <span className={styles.category}>{item.fields.category ? capitalise(item.fields.category) : ''}</span>
                    {item.fields.weight_grams > 0 && (
                      <span className={styles.weight}>{formatWeight(item.fields.weight_grams, unit)}</span>
                    )}
                  </div>
                  {item.status === 'upload_failed' && (
                    <button type="button" className={styles.retry} onClick={() => retryUpload(item.key)} disabled={!item.file}>
                      Retry upload
                    </button>
                  )}
                </div>
              </div>
            )
          })}
        </div>
      )}

      {counts.total > 0 && <div className={`${styles.barSpacer} ${selecting ? styles.barSpacerTall : ''}`} aria-hidden="true" />}
      {counts.total > 0 && selecting && (
        <div className={`${styles.bar} ${styles.barSelecting}`}>
          <p className={styles.barText}>
            {chosen.length === 0 ? 'Tap photos to choose them' : `${plural(chosen.length, 'photo')} chosen`}
          </p>
          <div className={styles.barButtons}>
            <button
              className={styles.btnOutline}
              type="button"
              onClick={() => setSelected(chosen.length === items.length ? [] : items.map((i) => i.key))}
            >
              {chosen.length === items.length ? 'Clear' : 'Select all'}
            </button>
            <button
              className={styles.btnOutline}
              type="button"
              onClick={() => setConfirmRemoveMany(true)}
              disabled={!chosenRemovable.length}
            >
              Remove{chosenRemovable.length ? ` ${chosenRemovable.length}` : ''}
            </button>
            <button
              className={styles.btnPrimary}
              type="button"
              onClick={addChosen}
              disabled={!!adding || !chosenReady.length}
            >
              Add{chosenReady.length ? ` ${chosenReady.length}` : ''}
            </button>
          </div>
        </div>
      )}
      {counts.total > 0 && !selecting && (
        <div className={styles.bar}>
          <p className={styles.barText}>
            {adding
              ? `${adding.added} of ${adding.total} added`
              : counts.inProgress > 0
              ? `${counts.read} of ${counts.total} ready`
              : needsDetails > 0
                ? `${plural(counts.complete, 'piece')} ready, ${needsDetails} need${needsDetails === 1 ? 's' : ''} details`
                : `${plural(counts.complete, 'piece')} ready`}
          </p>
          <button
            className={styles.btnPrimary}
            type="button"
            // Called with nothing: a click event here would be taken for a list of chosen pieces
            onClick={() => addToWardrobe()}
            disabled={!!adding || counts.inProgress > 0 || counts.complete === 0}
          >
            {adding ? 'Adding...' : `Add ${plural(counts.complete, 'item')}`}
          </button>
        </div>
      )}

      {confirmRemove && (
        <ConfirmModal
          message="Remove this photo? It won't be added to your wardrobe."
          confirmLabel="Yes, remove it"
          onConfirm={() => { const item = confirmRemove; setConfirmRemove(null); handleRemove(item) }}
          onCancel={() => setConfirmRemove(null)}
        />
      )}

      {confirmRemoveMany && (
        <ConfirmModal
          message={`Remove ${plural(chosenRemovable.length, 'photo')}? ${chosenRemovable.length === 1 ? "It won't" : "They won't"} be added to your wardrobe.`}
          confirmLabel="Yes, remove them"
          onConfirm={() => {
            setConfirmRemoveMany(false)
            removeItems(chosenRemovable.map((i) => i.key))
            stopSelecting()
          }}
          onCancel={() => setConfirmRemoveMany(false)}
        />
      )}

      {editing && (
        <BulkItemEditor
          key={editing.key}
          item={editing}
          position={editingIndex + 1}
          total={editable.length}
          hasNext={editingIndex < editable.length - 1}
          onSave={saveEdits}
          onRemove={() => setConfirmRemove(editing)}
          onClose={() => setEditingKey(null)}
        />
      )}
    </div>
  )
}
