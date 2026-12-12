import { useEffect, useState, useRef } from 'react'
import { useNavigate } from 'react-router-dom'
import { hasContent, useTripInProgress } from '../store/tripInProgress.js'
import { AnimatePresence } from 'framer-motion'
import { useTrips } from '../hooks/useTrips.js'
import api from '../utils/api.js'
import { formatWeight, toGrams, toUnit, useWeightUnit } from '../utils/weight.js'
import styles from './NewTripPage.module.css'
import { CarryOnIcon, CheckedBagIcon, HandbagIcon, BackpackIcon } from '../components/ui/BagIllustration.jsx'
import WardrobePickerModal from '../components/trips/WardrobePickerModal.jsx'
import BackLink from '../components/ui/BackLink.jsx'
import CustomTags from '../components/wardrobe/CustomTags.jsx'
import TripWeather from '../components/trips/TripWeather.jsx'
import VoiceTripRecorder from '../components/trips/VoiceTripRecorder.jsx'
import { addDays, isoDay } from '../utils/planDays.js'
import { isHeic, isImageFile, normalizeImage, normalizeImages } from '../utils/images.js'

const OCCASIONS = [
  'Sightseeing',
  'Business meetings',
  'Casual days',
  'Dinners out',
  'Beach',
  'Hiking',
  'Formal events',
  'Nightlife',
]

const BAG_TYPES = [
  {
    type: 'carry_on',
    label: 'Carry-On',
    defaultLimit: 7,
    defaultEmpty: 2,
    Icon: CarryOnIcon,
  },
  {
    type: 'checked',
    label: 'Checked Bag',
    defaultLimit: 23,
    defaultEmpty: 3,
    Icon: CheckedBagIcon,
  },
  {
    type: 'handbag',
    label: 'Handbag',
    defaultLimit: 5,
    defaultEmpty: 0.5,
    Icon: HandbagIcon,
  },
  {
    type: 'backpack',
    label: 'Backpack',
    defaultLimit: 10,
    defaultEmpty: 0.8,
    Icon: BackpackIcon,
  },
]

const MAX_IMAGES = 5
// A trip starts today at the earliest and up to a year ahead (the server checks the same)
const START_AHEAD_DAYS = 365
// Real forecasts reach this many days ahead; later days are last year's weather
const FORECAST_DAYS = 16

let bagCounter = 0

function generateBagId() {
  return `bag_${++bagCounter}_${Date.now()}`
}

function getBagLabel(type, existingBags) {
  const names = {
    carry_on: 'Carry-On',
    checked: 'Checked Bag',
    handbag: 'Handbag',
    backpack: 'Backpack',
  }
  const base = names[type] || type
  const count = existingBags.filter((b) => b.bag_type === type).length
  return count === 0 ? base : `${base} ${count + 1}`
}

export default function NewTripPage() {
  const { createTrip } = useTrips()
  const navigate = useNavigate()
  const unit = useWeightUnit()
  const fileInputRef = useRef(null)

  // A trip already under way (left for another page, or opened from drafts) carries on
  const [saved] = useState(() => {
    const trip = useTripInProgress.getState()
    return { form: trip.current() || {}, files: trip.inspirationFiles, previews: trip.inspirationPreviews }
  })
  const drafted = useTripInProgress((s) => s.drafted)
  const [name, setName] = useState(saved.form.name || '')
  const [destination, setDestination] = useState(saved.form.destination || '')
  const [startDate, setStartDate] = useState(saved.form.startDate || '')
  const [endDate, setEndDate] = useState(saved.form.endDate || '')
  const [occasions, setOccasions] = useState(saved.form.occasions || [])
  const [notes, setNotes] = useState(saved.form.notes || '')
  const [inspirationFiles, setInspirationFiles] = useState(saved.files)
  const [inspirationPreviews, setInspirationPreviews] = useState(saved.previews)
  const [inspoLink, setInspoLink] = useState('')
  const [linkLoading, setLinkLoading] = useState(false)
  const [inspoNote, setInspoNote] = useState('')
  // From a draft: photos aren't kept in drafts, so ask for them again
  const [photosToReadd] = useState(() => (!saved.files.length && saved.form.inspirationCount) || 0)

  // Bags
  const [bags, setBags] = useState(saved.form.bags || [])
  const [reservedItems, setReservedItems] = useState(saved.form.reservedItems || [])
  const [newReservedName, setNewReservedName] = useState(saved.form.newReservedName || '')
  const [newReservedWeight, setNewReservedWeight] = useState(saved.form.newReservedWeight || '')

  // Anchor items
  const [anchorItems, setAnchorItems] = useState(saved.form.anchorItems || [])
  const [showPickerModal, setShowPickerModal] = useState(false)

  // Itinerary (optional): read from a PDF or screenshots, then kept with the trip
  const itineraryInputRef = useRef(null)
  const [itinerary, setItinerary] = useState(saved.form.itinerary || null) // { summary, days: [{ date, plans }] }
  const [readingItinerary, setReadingItinerary] = useState(false)
  const [itineraryError, setItineraryError] = useState('')
  // From a spoken trip: limits like "only one coat", what PACK heard, and pieces it couldn't find
  const [packingRules, setPackingRules] = useState(saved.form.packingRules || [])
  const [voiceActive, setVoiceActive] = useState(false)
  const [heard, setHeard] = useState(saved.form.heard || '')
  const [notFound, setNotFound] = useState(saved.form.notFound || [])

  // Is the destination a real place? { status: ok | suggest | unknown | kept, ... }
  const [placeCheck, setPlaceCheck] = useState(saved.form.placeCheck || null)
  const [weather, setWeather] = useState({ days: [], place: null, loading: false })

  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  // Keep the trip as it's filled in, so it's still here after visiting another page
  const firstRun = useRef(true)
  useEffect(() => {
    if (firstRun.current) { firstRun.current = false; return }
    if (loading) return
    const form = {
      name, destination, startDate, endDate, occasions, notes, bags, reservedItems,
      newReservedName, newReservedWeight, anchorItems, itinerary, packingRules, heard, notFound,
      placeCheck, inspirationCount: inspirationFiles.length,
    }
    const trip = useTripInProgress.getState()
    if (!hasContent(form) && !trip.draftId) { trip.clear(); return }
    trip.update(form, { inspirationFiles, inspirationPreviews })
  }, [name, destination, startDate, endDate, occasions, notes, bags, reservedItems, newReservedName,
    newReservedWeight, anchorItems, itinerary, packingRules, heard, notFound, placeCheck,
    inspirationFiles, inspirationPreviews, loading])

  // Back to Plan: the trip so far goes to drafts, to finish another time
  async function leave(e) {
    e.preventDefault()
    const trip = useTripInProgress.getState()
    let note = ''
    if (hasContent(trip.current())) {
      try {
        await trip.moveToDrafts()
        note = 'saved'
      } catch {
        note = 'failed'
      }
    }
    if (note !== 'failed') trip.clear()
    navigate('/plan', { state: { leftNewTrip: true, draftNote: note } })
  }

  // ── Destination: spelling check, then the weather for each day ─────

  async function checkDestination(value = destination) {
    const typed = value.trim()
    if (!typed) { setPlaceCheck(null); return }
    try {
      const { data } = await api.post('/api/v1/trips/check-destination', { destination: typed })
      setPlaceCheck({ ...data.data, typed })
    } catch {
      setPlaceCheck(null)
    }
  }

  function acceptSuggestion() {
    setDestination(placeCheck.suggestion)
    setPlaceCheck({ status: 'ok', place: placeCheck.place, label: placeCheck.suggestion, typed: placeCheck.suggestion })
  }

  const placeConfirmed = placeCheck?.status === 'ok'
  const today = isoDay(new Date())
  const lastStart = addDays(today, START_AHEAD_DAYS)
  const dateProblem =
    startDate && startDate < today ? 'Pick a departure date from today onwards.'
      : startDate && startDate > lastStart ? 'Trips can be planned up to a year ahead. Pick an earlier departure.'
        : startDate && endDate && endDate < startDate ? 'Pick a return date on or after your departure.'
          : ''
  const datesValid = startDate && endDate && !dateProblem
  // Any day past the forecast window is an estimate from last year's weather
  const estimated = datesValid && endDate >= addDays(today, FORECAST_DAYS)

  function changeStart(value) {
    setStartDate(value)
    // Keep the return on or after the new departure
    if (value && endDate && endDate < value) setEndDate(value)
  }

  useEffect(() => {
    if (!placeConfirmed || !datesValid) {
      setWeather({ days: [], place: null, loading: false })
      return undefined
    }
    let live = true
    setWeather((w) => ({ ...w, loading: true }))
    const timer = setTimeout(() => {
      api.post('/api/v1/trips/weather-preview', { destination, start_date: startDate, end_date: endDate })
        .then(({ data }) => { if (live) setWeather({ ...data.data, loading: false }) })
        .catch(() => { if (live) setWeather({ days: [], place: null, loading: false }) })
    }, 400)
    return () => { live = false; clearTimeout(timer) }
  }, [placeConfirmed, destination, startDate, endDate, datesValid])

  // ── Spoken trip ────────────────────────────────────────────────────

  const CATEGORY_WORDS = {
    top: ['top', 'tops'], bottom: ['bottom', 'bottoms'], dress: ['dress', 'dresses'],
    outerwear: ['coat or jacket', 'coats or jackets'], shoes: ['pair of shoes', 'pairs of shoes'],
    bag: ['bag', 'bags'], accessory: ['accessory', 'accessories'],
  }
  function ruleText(rule) {
    const [one, many] = CATEGORY_WORDS[rule.category] || [rule.category, rule.category]
    return `At most ${rule.max_count} ${rule.max_count === 1 ? one : many}`
  }

  // What the last recording filled in, so a second recording can update it without
  // touching anything typed or picked by hand
  const fromVoice = useRef({ name: '', destination: '', start: '', end: '', notes: '' })

  function handleVoice(result) {
    const last = fromVoice.current
    // Fill a field when it's empty, or when the last recording filled it
    const mine = (value, lastValue) => !String(value).trim() || value === lastValue

    if (result.destination && mine(destination, last.destination)) {
      setDestination(result.destination)
      checkDestination(result.destination)
      last.destination = result.destination
    }
    if (result.start_date && mine(startDate, last.start)) { setStartDate(result.start_date); last.start = result.start_date }
    if (result.end_date && mine(endDate, last.end)) { setEndDate(result.end_date); last.end = result.end_date }
    if (result.occasions?.length) {
      setOccasions((prev) => [...prev, ...result.occasions.filter((o) => !prev.includes(o))])
    }
    if (result.destination && mine(name, last.name)) {
      const city = result.destination.split(',')[0].trim()
      const month = result.start_date
        ? new Date(`${result.start_date}T12:00:00`).toLocaleString('en', { month: 'long' })
        : ''
      const tripName = month ? `${city} in ${month}` : city
      setName(tripName)
      last.name = tripName
    }
    if (result.notes) {
      setNotes((prev) => {
        const typed = (last.notes ? prev.replace(last.notes, '') : prev).trim()
        return typed ? `${typed}\n${result.notes}` : result.notes
      })
      last.notes = result.notes
    }
    // A recording's plan replaces the last recording's plan, but never an uploaded itinerary
    if (result.summary || result.days?.length) {
      setItinerary((prev) => (prev?.source === 'file'
        ? prev
        : { summary: result.summary || '', days: result.days || [], source: 'voice' }))
    }
    // The pieces they named, and the ones PACK chose for them, ready to review.
    // These replace the last recording's pieces; ones picked by hand stay.
    setAnchorItems((prev) => {
      const byHand = prev.filter((a) => !a.source)
      const have = new Set(byHand.map((a) => a.item_id))
      return [...byHand, ...(result.anchors || []).filter((a) => !have.has(a.item_id))]
    })
    // Both recordings are read together, so their limits are the whole list
    setPackingRules(result.limits || [])
    // The bags they named replace the last recording's bags; bags added by hand stay
    if (result.bags?.length) {
      setBags((prev) => {
        const byHand = prev.filter((b) => !b.fromVoice)
        const next = [...byHand]
        for (const bag of result.bags) {
          if (byHand.some((b) => b.bag_type === bag.bag_type)) continue
          next.push(newBag(bag.bag_type, next, { limitKg: bag.limit_kg, noLimit: bag.no_limit, fromVoice: true }))
        }
        return next
      })
    }
    setNotFound(result.unmatched || [])
    setHeard(result.transcript || '')
  }

  // ── Itinerary ──────────────────────────────────────────────────────

  async function readItinerary(fileList) {
    const picked = Array.from(fileList || [])
    if (!picked.length) return
    setItineraryError('')
    setReadingItinerary(true)
    try {
      // iPhone screenshots (HEIC) become JPEGs the reader understands; PDFs pass through
      const files = await Promise.all(picked.map((f) => (isHeic(f) ? normalizeImage(f) : f)))
      const fd = new FormData()
      files.forEach((f) => fd.append('files', f))
      const { data } = await api.post('/api/v1/trips/read-itinerary', fd)
      const read = data.data
      // Fill in only what's still empty, so nothing typed is overwritten
      if (read.destination && !destination.trim()) {
        setDestination(read.destination)
        checkDestination(read.destination)
      }
      if (read.start_date && !startDate) setStartDate(read.start_date)
      if (read.end_date && !endDate) setEndDate(read.end_date)
      if (read.occasions?.length) {
        setOccasions((prev) => [...prev, ...read.occasions.filter((o) => !prev.includes(o))])
      }
      if (!name.trim() && read.destination) {
        const city = read.destination.split(',')[0].trim()
        const month = read.start_date
          ? new Date(`${read.start_date}T12:00:00`).toLocaleString('en', { month: 'long' })
          : ''
        setName(month ? `${city} in ${month}` : city)
      }
      setItinerary({ summary: read.summary || '', days: read.days || [], source: 'file' })
    } catch (err) {
      setItineraryError(err?.response?.data?.detail || "PACK couldn't read that itinerary. Try again, or fill the trip in below.")
    } finally {
      setReadingItinerary(false)
    }
  }

  // ── Bag builder logic ──────────────────────────────────────────────

  function newBag(type, existing, { limitKg = null, noLimit = false, fromVoice = false } = {}) {
    const typeObj = BAG_TYPES.find((t) => t.type === type)
    return {
      bag_id: generateBagId(),
      bag_type: type,
      label: getBagLabel(type, existing),
      // Typed in the user's unit; converted to grams below
      weight_limit: toUnit((limitKg ?? typeObj.defaultLimit) * 1000, unit),
      empty_weight: toUnit(typeObj.defaultEmpty * 1000, unit),
      // A bag nobody weighs, like a backpack: no cap on what goes in it
      no_limit: noLimit,
      fromVoice,
    }
  }

  function addBag(typeObj) {
    setBags((prev) => [...prev, newBag(typeObj.type, prev)])
  }

  function removeBag(bag_id) {
    setBags((prev) => prev.filter((b) => b.bag_id !== bag_id))
  }

  // "Limit kg" or "No limit". Choosing a limit fills in the bag type's usual
  // limit and empty weight (7 and 2 kg for a carry-on) when nothing is set yet
  function chooseBagLimit(bag_id, limited) {
    setBags((prev) => prev.map((b) => {
      if (b.bag_id !== bag_id) return b
      if (!limited) return { ...b, no_limit: true }
      const typeObj = BAG_TYPES.find((t) => t.type === b.bag_type)
      return {
        ...b,
        no_limit: false,
        weight_limit: Number(b.weight_limit) > 0 ? b.weight_limit : toUnit(typeObj.defaultLimit * 1000, unit),
        empty_weight: b.empty_weight !== '' && b.empty_weight != null ? b.empty_weight : toUnit(typeObj.defaultEmpty * 1000, unit),
      }
    }))
  }

  function updateBag(bag_id, field, value) {
    setBags((prev) =>
      prev.map((b) => (b.bag_id === bag_id ? { ...b, [field]: value } : b))
    )
  }

  const bagRows = bags.map((b) => {
    if (b.no_limit) return { ...b, limitG: 0, emptyG: 0, availG: 0 }
    const limitG = toGrams(b.weight_limit, unit)
    const emptyG = toGrams(b.empty_weight, unit)
    const availG = Math.max(0, limitG - emptyG)
    return { ...b, limitG, emptyG, availG }
  })

  // One bag with no limit means nothing caps what they bring
  const noWeightLimit = bagRows.some((b) => b.no_limit)
  const reservedTotal = reservedItems.reduce((s, r) => s + r.weight_grams, 0)
  const totalBagAvail = bagRows.reduce((s, b) => s + b.availG, 0)
  const totalClothingGrams = Math.max(0, totalBagAvail - reservedTotal)

  // ── Reserved items ─────────────────────────────────────────────────

  function addReservedItem() {
    const rname = newReservedName.trim()
    const grams = toGrams(newReservedWeight, unit)
    if (!rname || !grams) return
    setReservedItems((prev) => [...prev, { name: rname, weight_grams: grams }])
    setNewReservedName('')
    setNewReservedWeight('')
  }

  function removeReservedItem(idx) {
    setReservedItems((prev) => prev.filter((_, i) => i !== idx))
  }

  // ── Occasions / inspiration ────────────────────────────────────────

  function toggleOccasion(occ) {
    setOccasions((prev) =>
      prev.includes(occ) ? prev.filter((o) => o !== occ) : [...prev, occ]
    )
  }

  async function addInspiration(picked) {
    const available = MAX_IMAGES - inspirationFiles.length
    const toAdd = await normalizeImages(picked.filter(isImageFile).slice(0, available))
    if (!toAdd.length) return
    setInspirationFiles((prev) => [...prev, ...toAdd])
    toAdd.forEach((file) => {
      const reader = new FileReader()
      reader.onload = (ev) =>
        setInspirationPreviews((prev) => [...prev, { src: ev.target.result, name: file.name }])
      reader.readAsDataURL(file)
    })
  }

  async function handleInspirationChange(e) {
    const picked = Array.from(e.target.files || [])
    e.target.value = ''
    await addInspiration(picked)
  }

  // "Copy image" on Pinterest or anywhere, then paste (Cmd/Ctrl+V) on this page
  const addInspirationRef = useRef(addInspiration)
  addInspirationRef.current = addInspiration
  useEffect(() => {
    function onPaste(e) {
      const images = Array.from(e.clipboardData?.files || []).filter(isImageFile)
      if (!images.length) return
      e.preventDefault()
      setInspoNote('')
      addInspirationRef.current(images)
    }
    document.addEventListener('paste', onPaste)
    return () => document.removeEventListener('paste', onPaste)
  }, [])

  // The Paste image button: reads a copied image straight from the clipboard
  async function pasteInspiration() {
    setInspoNote('')
    try {
      const items = await navigator.clipboard.read()
      const files = []
      for (const item of items) {
        const type = item.types.find((t) => t.startsWith('image/'))
        if (type) files.push(new File([await item.getType(type)], `pasted.${type.split('/')[1]}`, { type }))
      }
      if (files.length) return addInspiration(files)
      setInspoNote('No image is copied. Right-click a picture, choose Copy image, then press Paste image.')
    } catch {
      setInspoNote('Your browser blocked reading the clipboard. Press Cmd+V (Ctrl+V on Windows) on this page instead.')
    }
  }

  // "Copy image address": PACK fetches the picture from the link
  async function addInspirationLink(e) {
    e.preventDefault()
    const url = inspoLink.trim()
    if (!url) return
    setInspoNote('')
    setLinkLoading(true)
    try {
      const { data } = await api.post('/api/v1/uploads/image-from-link', { url }, { responseType: 'blob' })
      await addInspiration([new File([data], 'linked-image.jpg', { type: 'image/jpeg' })])
      setInspoLink('')
    } catch (err) {
      let detail = ''
      try { detail = JSON.parse(await err.response?.data?.text?.())?.detail } catch { /* not JSON */ }
      setInspoNote(detail || "PACK couldn't open that link. Check it's an image address, then try again.")
    }
    setLinkLoading(false)
  }

  function removeInspiration(idx) {
    setInspirationFiles((prev) => prev.filter((_, i) => i !== idx))
    setInspirationPreviews((prev) => prev.filter((_, i) => i !== idx))
  }

  async function handleDrop(e) {
    e.preventDefault()
    await addInspiration(Array.from(e.dataTransfer.files))
  }

  // ── Anchor items ───────────────────────────────────────────────────

  function handlePickerConfirm(selectedItems) {
    // Merge with existing: keep notes for items already picked, add new ones
    setAnchorItems((prev) => {
      const existingMap = new Map(prev.map((a) => [a.item_id, a]))
      return selectedItems.map((item) => {
        const id = item.id || item._id
        return existingMap.has(id)
          ? existingMap.get(id)
          : { item_id: id, name: item.name, image_url: item.image_url, note: '' }
      })
    })
    setShowPickerModal(false)
  }

  function updateAnchorNote(item_id, note) {
    setAnchorItems((prev) =>
      prev.map((a) => (a.item_id === item_id ? { ...a, note } : a))
    )
  }

  function removeAnchorItem(item_id) {
    setAnchorItems((prev) => prev.filter((a) => a.item_id !== item_id))
  }

  // ── Submit ─────────────────────────────────────────────────────────

  async function handleSubmit(e) {
    e.preventDefault()
    if (!name.trim() || !destination.trim() || !startDate || !endDate) {
      setError('Fill in the trip name, destination, and dates to continue.')
      return
    }
    if (dateProblem) {
      setError(dateProblem)
      return
    }

    setLoading(true)
    setError('')

    try {
      const bagsPayload = bagRows.map((b) => ({
        bag_id: b.bag_id,
        bag_type: b.bag_type,
        label: b.label,
        weight_limit_grams: b.limitG,
        empty_bag_weight_grams: b.emptyG,
        available_grams: b.availG,
        no_limit: !!b.no_limit,
      }))

      const trip = await createTrip({
        name: name.trim(),
        destination: destination.trim(),
        start_date: startDate,
        end_date: endDate,
        occasions,
        notes: notes.trim(),
        itinerary_summary: itinerary?.summary || '',
        itinerary_days: (itinerary?.days || []).map((d) => ({ date: d.date || null, plans: d.plans })),
        packing_rules: packingRules,
        bags: bagsPayload,
        reserved_items: reservedItems,
        weight_unit: unit,
        anchor_items: anchorItems.map((a) => ({ item_id: a.item_id, note: a.note })),
      })

      if (inspirationFiles.length > 0) {
        const fd = new FormData()
        inspirationFiles.forEach((f) => fd.append('images', f))
        await api.post(`/api/v1/trips/${trip.id}/inspiration/upload`, fd)
        api.post(`/api/v1/trips/${trip.id}/inspiration/analyze`).catch(() => {})
      }

      // Planned: the trip in progress (and its draft) is done with
      const progress = useTripInProgress.getState()
      if (progress.draftId) api.delete(`/api/v1/trip-drafts/${progress.draftId}`).catch(() => {})
      progress.clear()
      navigate(`/trips/${trip.id}`)
    } catch {
      setError('Could not create trip. Check your connection and try again.')
      setLoading(false)
    }
  }

  const canAddMore = inspirationFiles.length < MAX_IMAGES

  return (
    <div className={styles.page}>
      <div className={styles.header}>
        <BackLink onClick={leave} className={styles.back}>Plan</BackLink>
        <p className={styles.pageLabel}>New Trip</p>
        <h1 className={styles.headline}>Where are you going?</h1>
        {drafted && (
          <p className={`${styles.dateNote} ${styles.draftNote}`} role="status">
            Saved to your drafts while you were away. Carry on here, or finish it later from Plan.
          </p>
        )}
        {photosToReadd > 0 && inspirationFiles.length === 0 && (
          <p className={`${styles.dateNote} ${styles.draftNote}`}>
            Your trip is back as you left it. Add your inspiration photos again: drafts keep everything but photos.
          </p>
        )}
      </div>

      <form className={styles.form} onSubmit={handleSubmit} noValidate>
        {/* Laptops: the trip on the left, what's going in the bag on the right */}
        <section className={styles.col} aria-labelledby="trip-col">
        <p className={styles.colLabel} id="trip-col"><span className={styles.colNum}>01</span> The trip</p>

        {/* Itinerary: optional, fills in the rest */}
        <div className={styles.field}>
          <label className={styles.label}>Itinerary <span className={styles.labelOptional}>optional</span></label>
          <p className={styles.inspirationSubtext}>
            Upload your plans as a PDF or screenshots. PACK fills in the trip and dresses you for each day.
          </p>
          {!itinerary && (
            <div className={`${styles.itineraryOptions} ${voiceActive || readingItinerary ? styles.itineraryOptionsVoice : ''}`}>
              {!voiceActive && (
                <div
                  className={`${styles.uploadZone} ${styles.uploadZoneShort} ${readingItinerary ? styles.uploadZoneBusy : ''}`}
                  onClick={() => !readingItinerary && itineraryInputRef.current?.click()}
                  onDrop={(e) => { e.preventDefault(); if (!readingItinerary) readItinerary(e.dataTransfer.files) }}
                  onDragOver={(e) => e.preventDefault()}
                  role="button"
                  tabIndex={0}
                  aria-disabled={readingItinerary}
                  onKeyDown={(e) => e.key === 'Enter' && !readingItinerary && itineraryInputRef.current?.click()}
                  aria-label="Upload an itinerary"
                >
                  <span className={styles.uploadZoneText} role={readingItinerary ? 'status' : undefined}>
                    {readingItinerary ? 'Reading your itinerary...' : 'Drop a PDF or screenshots here or click to browse'}
                  </span>
                </div>
              )}
              {!readingItinerary && <VoiceTripRecorder onResult={handleVoice} onActiveChange={setVoiceActive} />}
            </div>
          )}
          <input
            ref={itineraryInputRef}
            type="file"
            accept="application/pdf,image/png,image/jpeg,image/webp,image/heic,image/heif,.heic,.heif"
            multiple
            className={styles.hiddenInput}
            onChange={(e) => { readItinerary(e.target.files); e.target.value = '' }}
          />
          {itineraryError && <p className={styles.fieldError} role="alert">{itineraryError}</p>}
          {itinerary && (
            <div className={styles.itinerary}>
              {itinerary.summary && <p className={styles.itinerarySummary}>{itinerary.summary}</p>}
              {itinerary.days.length > 0 && (
                <ol className={styles.itineraryDays}>
                  {itinerary.days.map((d, i) => (
                    <li key={i}>
                      <span className={styles.itineraryDate}>
                        {d.date ? new Date(`${d.date}T12:00:00`).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' }) : 'Any day'}
                      </span>
                      <span>{d.plans}</span>
                    </li>
                  ))}
                </ol>
              )}
              <VoiceTripRecorder compact previousTranscript={heard} onResult={handleVoice} />
              {heard && (
                <details className={styles.heard}>
                  <summary>What PACK heard</summary>
                  <p>{heard}</p>
                </details>
              )}
              <button type="button" className={styles.textBtn} onClick={() => { setItinerary(null); setHeard(''); setPackingRules([]) }}>
                Remove itinerary
              </button>
            </div>
          )}
        </div>

        {/* 1. Trip name */}
        <div className={styles.field}>
          <label className={styles.label}>Trip Name</label>
          <input
            className={styles.input}
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Paris in June"
          />
        </div>

        {/* 2. Destination */}
        <div className={styles.field}>
          <label className={styles.label}>Destination</label>
          <input
            className={styles.input}
            type="text"
            value={destination}
            onChange={(e) => { setDestination(e.target.value); setPlaceCheck(null) }}
            onBlur={() => checkDestination()}
            placeholder="Paris, France"
            aria-describedby="destination-check"
          />
          <div id="destination-check" aria-live="polite">
            {placeCheck?.status === 'suggest' && (
              <div className={styles.placeHint}>
                <span>Did you mean <strong>{placeCheck.suggestion}</strong>?</span>
                <span className={styles.placeHintActions}>
                  <button type="button" className={styles.hintBtnPrimary} onClick={acceptSuggestion}>Yes</button>
                  <button type="button" className={styles.hintBtn} onClick={() => setPlaceCheck({ status: 'kept', typed: destination })}>
                    Keep &ldquo;{placeCheck.typed}&rdquo;
                  </button>
                </span>
              </div>
            )}
            {placeCheck?.status === 'unknown' && (
              <p className={styles.fieldNote}>
                We couldn&apos;t find &ldquo;{placeCheck.typed}&rdquo; on the map. Check the spelling, or keep it as it is.
              </p>
            )}
            {placeCheck?.status === 'ok' && placeCheck.label && (
              <p className={styles.fieldNote}>{placeCheck.label}</p>
            )}
          </div>
        </div>

        {/* 3. Dates */}
        <div className={styles.row}>
          <div className={styles.field}>
            <label className={styles.label}>Depart</label>
            <input
              className={styles.input}
              type="date"
              value={startDate}
              min={today}
              max={lastStart}
              aria-invalid={!!dateProblem && dateProblem !== 'Pick a return date on or after your departure.'}
              onChange={(e) => changeStart(e.target.value)}
            />
          </div>
          <div className={styles.field}>
            <label className={styles.label}>Return</label>
            <input
              className={styles.input}
              type="date"
              value={endDate}
              min={startDate || today}
              onChange={(e) => setEndDate(e.target.value)}
            />
          </div>
        </div>
        {dateProblem && <p className={styles.fieldError} role="alert">{dateProblem}</p>}
        {!dateProblem && estimated && (
          <p className={styles.dateNote}>
            {startDate >= addDays(today, FORECAST_DAYS) ? 'This trip is' : 'Part of this trip is'} more
            than two weeks away, past what forecasts can see. Its weather is an estimate from the same
            dates last year, and PACK packs layers that work a few degrees either side. The real
            forecast replaces it once your dates come into range.
          </p>
        )}

        {/* 4. Weather, fetched from the destination and dates */}
        {(weather.loading || weather.days.length > 0) && (
          <div className={styles.field}>
            <TripWeather days={weather.days} place={weather.place} loading={weather.loading} note={false} />
          </div>
        )}

        {/* 5. Occasions */}
        <div className={styles.field}>
          <label className={styles.label}>Occasions</label>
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
          <CustomTags
            values={occasions}
            onChange={setOccasions}
            presets={OCCASIONS}
            placeholder="Add your own, e.g. mehndi"
            label="Add your own occasion"
          />
        </div>

        </section>

        <section className={styles.col} aria-labelledby="pack-col">
        <p className={styles.colLabel} id="pack-col"><span className={styles.colNum}>02</span> What you&apos;re packing</p>

        {/* 6. Anchor items */}
        <div className={styles.field}>
          <label className={styles.label}>Items You're Definitely Bringing <span className={styles.labelOptional}>optional</span></label>
          <p className={styles.inspirationSubtext}>
            Select pieces from your wardrobe. Your stylist will build outfits around them.
          </p>

          {anchorItems.length > 0 && (
            <div className={styles.anchorList}>
              {anchorItems.map((a) => (
                <div key={a.item_id} className={styles.anchorRow}>
                  <div className={styles.anchorImg}>
                    {a.image_url ? (
                      <img src={a.image_url} alt={a.name} className={styles.anchorPhoto} />
                    ) : (
                      <div className={styles.anchorPlaceholder} />
                    )}
                  </div>
                  <div className={styles.anchorBody}>
                    <p className={styles.anchorName}>{a.name}</p>
                    {a.reason && <p className={styles.anchorReason}>{a.reason}</p>}
                    <input
                      className={styles.anchorNoteInput}
                      type="text"
                      placeholder="Any styling notes? (optional)"
                      value={a.note}
                      onChange={(e) => updateAnchorNote(a.item_id, e.target.value)}
                    />
                  </div>
                  <button
                    type="button"
                    className={styles.anchorRemove}
                    onClick={() => removeAnchorItem(a.item_id)}
                    aria-label={`Remove ${a.name}`}
                  >
                    ×
                  </button>
                </div>
              ))}
            </div>
          )}

          <button
            type="button"
            className={styles.anchorPickBtn}
            onClick={() => setShowPickerModal(true)}
          >
            {anchorItems.length === 0 ? '+ Choose from wardrobe' : '+ Add more items'}
          </button>
        </div>

        {/* Limits from a spoken trip, e.g. only one coat */}
        {(packingRules.length > 0 || notFound.length > 0) && (
          <div className={styles.field}>
            <label className={styles.label}>Your limits</label>
            {packingRules.length > 0 && (
              <div className={styles.rules}>
                {packingRules.map((rule) => (
                  <span key={rule.category} className={styles.rule} title={rule.said ? `You said: ${rule.said}` : undefined}>
                    {ruleText(rule)}
                    <button
                      type="button"
                      className={styles.ruleRemove}
                      onClick={() => setPackingRules((prev) => prev.filter((r) => r.category !== rule.category))}
                      aria-label={`Remove: ${ruleText(rule)}`}
                    >
                      ×
                    </button>
                  </span>
                ))}
              </div>
            )}
            {notFound.length > 0 && (
              <p className={styles.fieldNote}>
                PACK couldn&apos;t find {notFound.map((n) => `"${n}"`).join(', ')} in your wardrobe. Add it there, or choose it below.
              </p>
            )}
          </div>
        )}

        {/* 7. Notes */}
        <div className={styles.field}>
          <label className={styles.label}>Notes to Your Stylist</label>
          <textarea
            className={styles.textarea}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="I have a wedding on Saturday. I want to pack light but look put-together every day."
          />
        </div>

        {/* 8. Bag builder */}
        <div className={styles.field}>
          <label className={styles.label}>Your Bags</label>
          <p className={styles.inspirationSubtext}>Add every bag you're travelling with.</p>

          {/* Bag type buttons */}
          <div className={styles.bagTypeRow}>
            {BAG_TYPES.map(({ type, label, Icon, defaultLimit }) => (
              <button
                key={type}
                type="button"
                className={styles.bagTypeBtn}
                onClick={() => addBag({ type, label, defaultLimit, defaultEmpty: BAG_TYPES.find(b => b.type === type).defaultEmpty })}
              >
                <div className={styles.bagTypeIcon}>
                  <Icon size={0.6} style={{ color: 'var(--color-text-secondary)' }} />
                </div>
                <span className={styles.bagTypeName}>{label}</span>
                <span className={styles.bagTypeAdd}>+</span>
              </button>
            ))}
          </div>

          {/* Added bags list */}
          {bags.length > 0 && (
            <div className={styles.bagList}>
              {bagRows.map((b) => {
                const typeObj = BAG_TYPES.find((t) => t.type === b.bag_type)
                const Icon = typeObj?.Icon
                const isNegative = b.availG < 0
                return (
                  <div key={b.bag_id} className={styles.bagRow}>
                    <div className={styles.bagRowIcon}>
                      {Icon && <Icon size={0.38} style={{ color: 'var(--color-text-secondary)' }} />}
                    </div>
                    <span className={styles.bagRowLabel}>{b.label}</span>
                    <div className={styles.limitChoice} role="group" aria-label={`${b.label} weight limit`}>
                      <button
                        type="button"
                        className={`${styles.limitOption} ${!b.no_limit ? styles.limitOptionOn : ''}`}
                        aria-pressed={!b.no_limit}
                        onClick={() => chooseBagLimit(b.bag_id, true)}
                      >
                        Limit {unit}
                      </button>
                      <button
                        type="button"
                        className={`${styles.limitOption} ${b.no_limit ? styles.limitOptionOn : ''}`}
                        aria-pressed={!!b.no_limit}
                        onClick={() => chooseBagLimit(b.bag_id, false)}
                      >
                        No limit
                      </button>
                    </div>
                    <button
                      type="button"
                      className={styles.bagRemove}
                      onClick={() => removeBag(b.bag_id)}
                      aria-label={`Remove ${b.label}`}
                    >
                      ×
                    </button>
                    {!b.no_limit && (
                    <div className={styles.bagRowInputs}>
                      <div className={styles.bagInputGroup}>
                        <label className={styles.bagInputLabel} htmlFor={`limit-${b.bag_id}`}>Limit {unit}</label>
                        <input
                          id={`limit-${b.bag_id}`}
                          className={styles.bagInput}
                          type="number"
                          min="0"
                          step="0.5"
                          value={b.weight_limit}
                          onChange={(e) => updateBag(b.bag_id, 'weight_limit', e.target.value)}
                        />
                      </div>
                      <div className={styles.bagInputGroup}>
                        <label className={styles.bagInputLabel} htmlFor={`empty-${b.bag_id}`}>Empty {unit}</label>
                        <input
                          id={`empty-${b.bag_id}`}
                          className={styles.bagInput}
                          type="number"
                          min="0"
                          step="0.1"
                          value={b.empty_weight}
                          onChange={(e) => updateBag(b.bag_id, 'empty_weight', e.target.value)}
                        />
                      </div>
                      <span className={`${styles.bagAvail} ${isNegative ? styles.bagAvailError : ''}`}>
                        = {formatWeight(b.availG, unit)} for clothes
                      </span>
                    </div>
                    )}
                  </div>
                )
              })}
            </div>
          )}
        </div>

        {/* 9. Reserved items: only matter when a weight limit does */}
        {bags.length > 0 && !noWeightLimit && (
          <div className={styles.field}>
            <label className={styles.label}>Reserved Space</label>
            <p className={styles.inspirationSubtext}>
              Laptop, toiletries, shoes: things that take weight but aren&apos;t outfits.
            </p>
            {reservedItems.length > 0 && (
              <div className={styles.reservedList}>
                {reservedItems.map((r, idx) => (
                  <div key={idx} className={styles.reservedItem}>
                    <span className={styles.reservedName}>{r.name}</span>
                    <span className={styles.reservedWeight}>{formatWeight(r.weight_grams, unit)}</span>
                    <button
                      type="button"
                      className={styles.reservedRemove}
                      onClick={() => removeReservedItem(idx)}
                      aria-label={`Remove ${r.name}`}
                    >
                      ×
                    </button>
                  </div>
                ))}
              </div>
            )}
            <div className={styles.reservedInputRow}>
              <input
                className={`${styles.input} ${styles.reservedInputName}`}
                type="text"
                placeholder="Item name"
                value={newReservedName}
                onChange={(e) => setNewReservedName(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), addReservedItem())}
              />
              <input
                className={`${styles.input} ${styles.reservedInputWeight}`}
                type="number"
                min="0"
                step="0.1"
                placeholder={unit}
                value={newReservedWeight}
                onChange={(e) => setNewReservedWeight(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), addReservedItem())}
              />
              <button type="button" className={styles.reservedAdd} onClick={addReservedItem}>
                Add
              </button>
            </div>
          </div>
        )}

        {/* 10. Live weight total */}
        {bags.length > 0 && (
          <div className={styles.weightCalc}>
            <p className={styles.weightCalcTitle}>Total Available for Clothes</p>
            <p className={styles.weightCalcBig}>{noWeightLimit ? 'No limit' : formatWeight(totalClothingGrams, unit)}</p>
            <div className={styles.weightCalcBreakdown}>
              {bagRows.map((b) => (
                <div key={b.bag_id} className={`${styles.weightCalcLine} ${b.availG < 0 ? styles.weightCalcError : ''}`}>
                  {b.no_limit
                    ? `${b.label}: no weight limit`
                    : `${b.label}: ${formatWeight(b.limitG, unit)} − ${formatWeight(b.emptyG, unit)} bag = ${formatWeight(b.availG, unit)}`}
                </div>
              ))}
              {noWeightLimit && (
                <div className={`${styles.weightCalcLine} ${styles.weightCalcLineTotal}`}>
                  PACK plans for the trip without weighing what you bring.
                </div>
              )}
              {!noWeightLimit && reservedItems.length > 0 && (
                <div className={styles.weightCalcLine}>
                  Reserved: −{formatWeight(reservedTotal, unit)}
                </div>
              )}
              {bags.length > 1 && !noWeightLimit && (
                <div className={`${styles.weightCalcLine} ${styles.weightCalcLineTotal}`}>
                  Total: {formatWeight(totalClothingGrams, unit)} available for clothing
                </div>
              )}
            </div>
          </div>
        )}

        {/* 11. Inspiration upload */}
        <div className={styles.field}>
          <label className={styles.label}>Style Inspiration <span className={styles.labelOptional}>optional</span></label>
          <p className={styles.inspirationSubtext}>
            Pinterest pins, screenshots or moodboards. Drop them in, paste a copied image, or paste its image address.
          </p>

          {inspirationPreviews.length > 0 && (
            <div className={styles.thumbnailRow}>
              {inspirationPreviews.map((img, idx) => (
                <div key={idx} className={styles.thumbnail}>
                  <img src={img.src} alt={img.name} className={styles.thumbnailImg} />
                  <button
                    type="button"
                    className={styles.thumbnailRemove}
                    onClick={() => removeInspiration(idx)}
                    aria-label={`Remove ${img.name}`}
                  >
                    ×
                  </button>
                </div>
              ))}
            </div>
          )}

          {canAddMore && (
            <div
              className={styles.uploadZone}
              onClick={() => fileInputRef.current?.click()}
              onDrop={handleDrop}
              onDragOver={(e) => e.preventDefault()}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => e.key === 'Enter' && fileInputRef.current?.click()}
              aria-label="Upload inspiration images"
            >
              <span className={styles.uploadZoneText}>
                {inspirationFiles.length === 0
                  ? 'Drop images here or click to browse'
                  : `Add more (${MAX_IMAGES - inspirationFiles.length} remaining)`}
              </span>
            </div>
          )}

          {canAddMore && (
            <div className={styles.inspoLinkRow}>
              <label htmlFor="inspo-link" className={styles.srOnly}>Image address</label>
              <input
                id="inspo-link"
                type="url"
                inputMode="url"
                className={styles.input}
                placeholder="Paste an image address"
                value={inspoLink}
                onChange={(e) => setInspoLink(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && addInspirationLink(e)}
                disabled={linkLoading}
              />
              <button type="button" className={styles.inspoBtn} onClick={addInspirationLink} disabled={linkLoading || !inspoLink.trim()}>
                {linkLoading ? 'Adding...' : 'Add'}
              </button>
              <button type="button" className={styles.inspoBtn} onClick={pasteInspiration}>
                Paste image
              </button>
            </div>
          )}
          {inspoNote && <p className={styles.inspoNote} role="status">{inspoNote}</p>}

          <input
            ref={fileInputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp,image/heic,image/heif,.heic,.heif"
            multiple
            className={styles.fileInput}
            onChange={handleInspirationChange}
          />
        </div>

        {error && <p className={styles.error}>{error}</p>}

        <button
          type="submit"
          className={styles.btnSubmit}
          disabled={loading || !name.trim() || !destination.trim() || !datesValid}
        >
          {loading ? 'Creating your trip...' : 'Plan This Trip'}
        </button>
        </section>
      </form>

      <AnimatePresence>
        {showPickerModal && (
          <WardrobePickerModal
            selectedIds={anchorItems.map((a) => a.item_id)}
            onConfirm={handlePickerConfirm}
            onClose={() => setShowPickerModal(false)}
          />
        )}
      </AnimatePresence>
    </div>
  )
}
