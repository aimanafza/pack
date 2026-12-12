import { useState } from 'react'
import { createPortal } from 'react-dom'
import { useNavigate } from 'react-router-dom'
import styles from './TripDetail.module.css'
import ConfirmModal from '../ui/ConfirmModal.jsx'
import LookbookSection from '../LookbookSection.jsx'
import ForwardLink from '../ui/ForwardLink.jsx'
import CustomTags from '../wardrobe/CustomTags.jsx'
import TripWeather from './TripWeather.jsx'
import ChoicePills from '../wardrobe/ChoicePills.jsx'
import { FORMALITIES } from '../../utils/itemFields.js'
import { addDays, isoDay } from '../../utils/planDays.js'

const OCCASIONS = [
  'Sightseeing', 'Business meetings', 'Casual days', 'Dinners out',
  'Beach', 'Hiking', 'Formal events', 'Nightlife',
]

function formatDate(d) {
  return new Date(d + 'T00:00:00').toLocaleDateString('en-US', {
    month: 'long', day: 'numeric', year: 'numeric',
  })
}

// PACK writes plain sentences: no dashes in anything it shows
const undash = (text) => (text || '').replace(/\s*[—–]\s*/g, ', ')

/* ─── Vibe editor: PACK read the inspiration, the traveller has the last word ── */
function VibeEditor({ vibe, onSave, onCancel }) {
  const [summary, setSummary] = useState(undash(vibe.summary))
  const [keywords, setKeywords] = useState([...(vibe.style_keywords || [])])
  const [colours, setColours] = useState([...(vibe.color_palette || [])])
  const [formality, setFormality] = useState(vibe.formality_level || '')
  const [avoid, setAvoid] = useState([...(vibe.avoid || [])])
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  async function save() {
    setSaving(true)
    setError('')
    try {
      await onSave({
        summary: summary.trim(),
        style_keywords: keywords,
        color_palette: colours,
        formality_level: formality,
        avoid,
      })
    } catch {
      setError("Your vibe didn't save. Check your connection and try again.")
      setSaving(false)
    }
  }

  return (
    <div className={styles.vibeEditor}>
      <div className={styles.editField}>
        <label className={styles.editLabel} htmlFor="vibe-summary">In a few words</label>
        <textarea
          id="vibe-summary"
          className={styles.editTextarea}
          rows={4}
          maxLength={600}
          value={summary}
          onChange={(e) => setSummary(e.target.value)}
        />
      </div>
      <div className={styles.editField}>
        <span className={styles.editLabel}>Style</span>
        <CustomTags values={keywords} onChange={setKeywords} placeholder="Add a word, e.g. relaxed tailoring" label="Add a style word" />
      </div>
      <div className={styles.editField}>
        <span className={styles.editLabel}>Colours</span>
        <CustomTags values={colours} onChange={setColours} placeholder="Add a colour, e.g. camel" label="Add a colour" />
      </div>
      <div className={styles.editField}>
        <span className={styles.editLabel} id="vibe-formality">Formality</span>
        <ChoicePills
          options={FORMALITIES}
          value={formality}
          onChange={setFormality}
          labelledBy="vibe-formality"
          allowClear
          customPlaceholder="Add your own"
          customLabel="Add your own formality"
        />
      </div>
      <div className={styles.editField}>
        <span className={styles.editLabel}>Avoid</span>
        <CustomTags values={avoid} onChange={setAvoid} placeholder="Add something to avoid, e.g. logos" label="Add something to avoid" />
      </div>
      {error && <p className={styles.vibeError} role="alert">{error}</p>}
      <div className={styles.editActions}>
        <button type="button" className={styles.btnSave} onClick={save} disabled={saving || !summary.trim()}>
          {saving ? 'Saving...' : 'Save vibe'}
        </button>
        <button type="button" className={styles.btnCancelEdit} onClick={onCancel} disabled={saving}>
          Cancel
        </button>
      </div>
    </div>
  )
}

/* ─── Vibe card ─────────────────────────────────────────────────── */
function VibeCard({ vibe }) {
  return (
    <div className={styles.vibeCard}>
      <p className={styles.vibeSummary}>{undash(vibe.summary)}</p>

      {vibe.style_keywords.length > 0 && (
        <div className={styles.vibeRow}>
          {vibe.style_keywords.map((kw) => (
            <span key={kw} className={styles.vibePill}>{kw}</span>
          ))}
        </div>
      )}

      {vibe.color_palette.length > 0 && (
        <div className={styles.vibeRow}>
          {vibe.color_palette.map((color) => (
            <span key={color} className={styles.colorChip}>
              <span
                className={styles.colorSwatch}
                style={{ background: color.toLowerCase().replace(/\s/g, '') }}
              />
              {color}
            </span>
          ))}
        </div>
      )}

      {vibe.formality_level && (
        <div className={styles.vibeRow}>
          <span className={styles.formalityTag}>{vibe.formality_level}</span>
        </div>
      )}

      {vibe.avoid.length > 0 && (
        <div className={styles.avoidRow}>
          <span className={styles.avoidLabel}>Avoid</span>
          <div className={styles.vibeRow}>
            {vibe.avoid.map((item) => (
              <span key={item} className={styles.avoidTag}>{item}</span>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}

/* ─── Vibe section (left column, below trip info) ─────────────── */
function VibeSection({ trip, onSaveVibe }) {
  const hasImages = trip.inspiration_images?.length > 0
  const hasVibe = !!trip.vibe_analysis
  const [editingVibe, setEditingVibe] = useState(false)

  return (
    <div className={styles.vibeSection}>
      <div className={styles.vibeHead}>
        <p className={styles.colLabel}>Your Vibe</p>
        {hasVibe && !editingVibe && (
          <button type="button" className={styles.vibeEdit} onClick={() => setEditingVibe(true)}>
            Edit
          </button>
        )}
      </div>

      {hasImages && (
        <div className={styles.inspRow}>
          {trip.inspiration_images.map((img, i) => (
            <img
              key={i}
              src={img.url}
              alt={`Inspiration ${i + 1}`}
              className={styles.inspThumb}
            />
          ))}
        </div>
      )}

      {hasVibe && editingVibe ? (
        <VibeEditor
          vibe={trip.vibe_analysis}
          onCancel={() => setEditingVibe(false)}
          onSave={async (vibe) => {
            await onSaveVibe(vibe)
            setEditingVibe(false)
          }}
        />
      ) : hasVibe ? (
        <VibeCard vibe={trip.vibe_analysis} />
      ) : hasImages ? (
        <p className={styles.analyzingText}>Analyzing your vibe...</p>
      ) : (
        <ForwardLink to="/trips/new" className={styles.addInspLink}>Add inspiration</ForwardLink>
      )}
    </div>
  )
}

/* ─── Regenerate Modal ────────────────────────────────────────── */
function RegenerateModal({ trip, onRegenerateAll, onRegenerateSelected, onClose, loading }) {
  const [mode, setMode] = useState('all') // 'all' | 'select'
  const [selected, setSelected] = useState(new Set())

  const approvedOutfits = trip.packing_list?.outfits?.filter(
    (o) => trip.approved_outfits?.includes(o.name)
  ) ?? []

  function toggleOutfit(name) {
    setSelected((prev) => {
      const next = new Set(prev)
      next.has(name) ? next.delete(name) : next.add(name)
      return next
    })
  }

  function handleConfirm() {
    if (mode === 'all') {
      onRegenerateAll()
    } else {
      onRegenerateSelected([...selected])
    }
  }

  const canConfirm = mode === 'all' || selected.size > 0
  const btnLabel = mode === 'all'
    ? 'Regenerate all looks'
    : selected.size > 0
    ? `Regenerate ${selected.size} look${selected.size !== 1 ? 's' : ''}`
    : 'Select looks to regenerate'

  function handleOverlayClick(e) {
    if (e.target === e.currentTarget) onClose()
  }

  return createPortal(
    <div className={styles.regenOverlay} onClick={handleOverlayClick}>
      <div className={styles.regenModal}>
        <h2 className={styles.regenTitle}>Regenerate outfits</h2>
        <p className={styles.regenSubtitle}>Choose which looks to redo</p>

        <div className={styles.regenModeRow}>
          <button
            type="button"
            className={`${styles.regenModeBtn} ${mode === 'all' ? styles.regenModeBtnActive : ''}`}
            onClick={() => setMode('all')}
          >
            All outfits
          </button>
          <button
            type="button"
            className={`${styles.regenModeBtn} ${mode === 'select' ? styles.regenModeBtnActive : ''}`}
            onClick={() => setMode('select')}
          >
            Select looks
          </button>
        </div>

        {mode === 'select' && approvedOutfits.length > 0 && (
          <div className={styles.regenGrid}>
            {approvedOutfits.map((outfit) => {
              const isSelected = selected.has(outfit.name)
              return (
                <button
                  key={outfit.outfit_id || outfit.name}
                  type="button"
                  className={`${styles.regenCard} ${isSelected ? styles.regenCardSelected : ''}`}
                  onClick={() => toggleOutfit(outfit.name)}
                >
                  {isSelected && <span className={styles.regenCheck}>✓</span>}
                  <div className={styles.regenCardImg}>
                    {(outfit.generated_image_url || outfit.lookbook_image_url) ? (
                      <img src={outfit.generated_image_url || outfit.lookbook_image_url} alt={outfit.name} className={styles.regenCardPhoto} />
                    ) : (
                      <div className={styles.regenCardPlaceholder} />
                    )}
                  </div>
                  <p className={styles.regenCardLabel}>
                    {outfit.day_label || outfit.name}
                  </p>
                </button>
              )
            })}
          </div>
        )}

        {loading && (
          <p className={styles.regenLoading}>Generating new outfits...</p>
        )}

        <div className={styles.regenActions}>
          <button type="button" className={styles.regenCancel} onClick={onClose} disabled={loading}>
            Cancel
          </button>
          <button
            type="button"
            className={styles.regenConfirm}
            onClick={handleConfirm}
            disabled={!canConfirm || loading}
          >
            {btnLabel}
          </button>
        </div>
      </div>
    </div>,
    document.body
  )
}

/* ─── Right column — packing ──────────────────────────────────── */
function PackingColumn({ trip, onGeneratePacking, onUnapproveOutfits, packingLoading, packingError, regenOpen, setRegenOpen }) {
  const navigate = useNavigate()
  const hasVibe = !!trip.vibe_analysis
  const hasPacking = !!trip.packing_list
  const hasApproved = trip.approved_outfits?.length > 0

  function handleRegenerateAll() {
    onGeneratePacking()
    // modal closes after navigate (triggered inside handleGeneratePacking)
    setRegenOpen(false)
  }

  function handleRegenerateSelected(outfitNames) {
    setRegenOpen(false)
    onUnapproveOutfits(outfitNames)
  }

  return (
    <div className={styles.packingCol}>
      <p className={styles.colLabel}>Packing</p>

      {!hasPacking ? (
        <button
          className={styles.btnGenerate}
          onClick={() => navigate(`/trips/${trip.id}/review`)}
          type="button"
        >
          {hasVibe ? 'Build Outfits from Your Vibe' : 'Build My Packing List'}
        </button>
      ) : (
        <div className={styles.packingReady}>
          <div className={styles.stylistNote}>
            <p className={styles.stylistNoteText}>{trip.packing_list.stylist_note}</p>
          </div>

          {hasApproved ? (
            <div className={styles.approvedSummary}>
              <p className={styles.approvedCount}>
                {trip.approved_outfits.length} outfit{trip.approved_outfits.length !== 1 ? 's' : ''} approved
              </p>
              <button
                className={styles.btnPrimary}
                onClick={() => navigate(`/trips/${trip.id}/pack`)}
                type="button"
              >
                Go to Packing
              </button>
            </div>
          ) : (
            <button
              className={styles.btnPrimary}
              onClick={() => navigate(`/trips/${trip.id}/review`)}
              type="button"
            >
              Review Outfits
            </button>
          )}
        </div>
      )}

      {hasPacking && (
        <button
          className={styles.btnRegenerate}
          onClick={() => setRegenOpen(true)}
          type="button"
        >
          Restyle outfits
        </button>
      )}

      {packingError && (
        <p className={styles.packingError}>{packingError}</p>
      )}

      {regenOpen && (
        <RegenerateModal
          trip={trip}
          onRegenerateAll={handleRegenerateAll}
          onRegenerateSelected={handleRegenerateSelected}
          onClose={() => setRegenOpen(false)}
          loading={packingLoading}
        />
      )}
    </div>
  )
}

/* ─── Edit form ───────────────────────────────────────────────── */
function EditTripForm({ trip, onSave, onCancel }) {
  const [name, setName] = useState(trip.name)
  const [destination, setDestination] = useState(trip.destination)
  const [startDate, setStartDate] = useState(trip.start_date)
  const [endDate, setEndDate] = useState(trip.end_date)
  const [occasions, setOccasions] = useState([...(trip.occasions || [])])
  const [notes, setNotes] = useState(trip.notes || '')
  const [saving, setSaving] = useState(false)

  // A new departure can be today up to a year ahead; a trip already under way keeps its own
  const today = isoDay(new Date())
  const earliest = trip.start_date < today ? trip.start_date : today
  const lastStart = addDays(today, 365)
  const dateProblem =
    startDate !== trip.start_date && startDate < today ? 'Pick a departure date from today onwards.'
      : startDate > lastStart ? 'Trips can be planned up to a year ahead. Pick an earlier departure.'
        : endDate < startDate ? 'Pick a return date on or after your departure.'
          : ''

  function changeStart(value) {
    setStartDate(value)
    if (value && endDate < value) setEndDate(value)
  }

  function toggleOccasion(occ) {
    setOccasions((prev) => prev.includes(occ) ? prev.filter((o) => o !== occ) : [...prev, occ])
  }

  async function handleSave() {
    if (dateProblem) return
    setSaving(true)
    await onSave({ name, destination, start_date: startDate, end_date: endDate, occasions, notes })
    setSaving(false)
  }

  return (
    <div className={styles.editForm}>
      <p className={styles.editFormLabel}>Editing Trip</p>

      <div className={styles.editField}>
        <label className={styles.editLabel}>Trip Name</label>
        <input className={styles.editInput} value={name} onChange={(e) => setName(e.target.value)} />
      </div>

      <div className={styles.editField}>
        <label className={styles.editLabel}>Destination</label>
        <input className={styles.editInput} value={destination} onChange={(e) => setDestination(e.target.value)} />
      </div>

      <div className={styles.editRow}>
        <div className={styles.editField}>
          <label className={styles.editLabel}>Depart</label>
          <input className={styles.editInput} type="date" value={startDate} min={earliest} max={lastStart} onChange={(e) => changeStart(e.target.value)} />
        </div>
        <div className={styles.editField}>
          <label className={styles.editLabel}>Return</label>
          <input className={styles.editInput} type="date" value={endDate} min={startDate} onChange={(e) => setEndDate(e.target.value)} />
        </div>
      </div>
      {dateProblem && <p className={styles.editError} role="alert">{dateProblem}</p>}

      <div className={styles.editField}>
        <label className={styles.editLabel}>Occasions</label>
        <div className={styles.pillGroup}>
          {OCCASIONS.map((occ) => (
            <button
              key={occ}
              type="button"
              className={`${styles.editPill} ${occasions.includes(occ) ? styles.editPillActive : ''}`}
              onClick={() => toggleOccasion(occ)}
            >
              {occ}
            </button>
          ))}
        </div>
        <CustomTags
          values={occasions}
          onChange={setOccasions}
          presets={OCCASIONS}
          placeholder="Add your own, e.g. mehndi"
          label="Add your own occasion"
        />
      </div>

      <div className={styles.editField}>
        <label className={styles.editLabel}>Notes to your stylist</label>
        <textarea className={styles.editTextarea} value={notes} onChange={(e) => setNotes(e.target.value)} />
      </div>

      <div className={styles.editActions}>
        <button className={styles.btnSave} onClick={handleSave} disabled={saving || !!dateProblem} type="button">
          {saving ? 'Saving...' : 'Save changes'}
        </button>
        <button className={styles.btnCancelEdit} onClick={onCancel} disabled={saving} type="button">
          Cancel
        </button>
      </div>
    </div>
  )
}

/* ─── Main TripDetail ─────────────────────────────────────────── */
export default function TripDetail({ trip, onGeneratePacking, onUnapproveOutfits, onEditTrip, onDeleteTrip, packingLoading, packingError }) {
  const [editing, setEditing] = useState(false)
  const [confirmingDelete, setConfirmingDelete] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [regenPrompt, setRegenPrompt] = useState(false) // post-edit regen nudge
  const [regenOpen, setRegenOpen] = useState(false)     // full regen modal

  async function handleDelete() {
    setDeleting(true)
    await onDeleteTrip()
  }

  // A changed vibe changes the styling, so offer to restyle like any other edit
  async function handleSaveVibe(vibe) {
    await onEditTrip(trip.id, { vibe_analysis: vibe })
    if (trip.packing_list) setRegenPrompt(true)
  }

  async function handleSave(updates) {
    await onEditTrip(trip.id, updates)
    setEditing(false)
    if (trip.packing_list) {
      setRegenPrompt(true)
    }
  }

  return (
    <div className={styles.detail}>
      {/* Trip header */}
      <div className={`${styles.tripHeader} ${editing ? styles.tripHeaderEditing : ''} ${regenPrompt ? styles.tripHeaderNudge : ''}`}>
        <p className={styles.headerLabel}>Your Trip</p>
        <h1 className={styles.tripName}>{trip.name}</h1>
        <div className={styles.tripMeta}>
          <span className={styles.tripDestDates}>
            {trip.destination} &nbsp;·&nbsp; {formatDate(trip.start_date)} – {formatDate(trip.end_date)}
          </span>
          <span className={`${styles.statusTag} ${styles[`status_${trip.status}`]}`}>
            {trip.status}
          </span>
        </div>
        <div className={styles.tripActions}>
          <button
            className={styles.btnEditTrip}
            onClick={() => setEditing((v) => !v)}
            type="button"
          >
            {editing ? 'Cancel' : 'Edit trip'}
          </button>
          <button
            className={styles.btnDeleteTrip}
            onClick={() => setConfirmingDelete(true)}
            type="button"
          >
            Delete trip
          </button>
        </div>

        {confirmingDelete && (
          <ConfirmModal
            message="Delete this trip? This can't be undone."
            confirmLabel="Yes, delete it"
            onConfirm={handleDelete}
            onCancel={() => setConfirmingDelete(false)}
            loading={deleting}
          />
        )}
      </div>

      {editing ? (
        <EditTripForm trip={trip} onSave={handleSave} onCancel={() => setEditing(false)} />
      ) : (
        <>
          {/* Post-edit regen nudge */}
          {regenPrompt && (
            <div className={styles.regenNudge}>
              <p className={styles.regenNudgeText}>Trip updated. Want to refresh your looks?</p>
              <div className={styles.regenNudgeActions}>
                <button
                  type="button"
                  className={styles.regenNudgeYes}
                  onClick={() => { setRegenPrompt(false); setRegenOpen(true) }}
                >
                  Refresh looks
                </button>
                <button
                  type="button"
                  className={styles.regenNudgeNo}
                  onClick={() => setRegenPrompt(false)}
                >
                  Keep as is
                </button>
              </div>
            </div>
          )}
          {regenPrompt && <hr className={styles.regenNudgeDivider} />}

          {/* Two-column body */}
          <div className={styles.body}>
            {/* Left column */}
            <div className={styles.leftCol}>
              <div className={styles.infoTags}>
                <span className={styles.infoTag}>{trip.duration_days} days</span>
                {trip.occasions.map((occ) => (
                  <span key={occ} className={styles.infoTag}>{occ}</span>
                ))}
              </div>

              {trip.forecast?.length > 0 && (
                <div className={styles.tripWeather}>
                  <TripWeather days={trip.forecast} place={trip.place} />
                </div>
              )}

              {(trip.itinerary_summary || trip.itinerary_days?.length > 0) && (
                <div className={styles.tripItinerary}>
                  <p className={styles.tripItineraryLabel}>Your itinerary</p>
                  {trip.itinerary_summary && <p className={styles.tripNotes}>{trip.itinerary_summary}</p>}
                  {trip.itinerary_days?.length > 0 && (
                    <ol className={styles.tripItineraryDays}>
                      {trip.itinerary_days.map((d, i) => (
                        <li key={i}>
                          <span className={styles.tripItineraryDate}>
                            {d.date ? new Date(`${d.date}T12:00:00`).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' }) : 'Any day'}
                          </span>
                          <span>{d.plans}</span>
                        </li>
                      ))}
                    </ol>
                  )}
                </div>
              )}

              {trip.notes && (
                <p className={styles.tripNotes}>{trip.notes}</p>
              )}

              <VibeSection trip={trip} onSaveVibe={handleSaveVibe} />
            </div>

            {/* Right column */}
            <div className={styles.rightCol}>
              <PackingColumn
                trip={trip}
                onGeneratePacking={onGeneratePacking}
                onUnapproveOutfits={onUnapproveOutfits}
                packingLoading={packingLoading}
                packingError={packingError}
                regenOpen={regenOpen}
                setRegenOpen={setRegenOpen}
              />
            </div>
          </div>

          {/* Lookbook — full width, below both columns */}
          {(() => {
            const approvedOutfits = trip.packing_list?.outfits?.filter(
              (o) => trip.approved_outfits?.includes(o.name)
            ) ?? []
            return approvedOutfits.length > 0 ? (
              <LookbookSection trip={trip} outfits={approvedOutfits} />
            ) : null
          })()}
        </>
      )}
    </div>
  )
}
