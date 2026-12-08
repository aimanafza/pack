import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { AnimatePresence } from 'framer-motion'
import api from '../utils/api.js'
import useStore from '../store/index.js'
import { useTrips } from '../hooks/useTrips.js'
import { useWardrobe } from '../hooks/useWardrobe.js'
import { useNewTrip } from '../hooks/useNewTrip.js'
import LookCollage from '../components/daily/LookCollage.jsx'
import TripCard from '../components/trips/TripCard.jsx'
import WardrobeGateModal from '../components/trips/WardrobeGateModal.jsx'
import ForwardLink from '../components/ui/ForwardLink.jsx'
import Chevron from '../components/ui/Chevron.jsx'
import PlanCalendar from '../components/plan/PlanCalendar.jsx'
import DayPlanSheet from '../components/plan/DayPlanSheet.jsx'
import { addDays, isoDay, outfitItems, packedShare, parseDay, tripOn } from '../utils/planDays.js'
import { shortfallText, wardrobeShortfall } from '../utils/wardrobeReady.js'
import styles from './PlanPage.module.css'

const PLAN_AHEAD_DAYS = 31

function monthStart(iso) {
  return `${iso.slice(0, 7)}-01`
}
function shiftMonth(iso, n) {
  const d = parseDay(monthStart(iso))
  d.setMonth(d.getMonth() + n)
  return isoDay(d)
}
// The calendar always shows six weeks, starting on the Monday on or before the 1st
function gridStart(month) {
  const first = parseDay(month)
  return addDays(month, -((first.getDay() + 6) % 7))
}

function getLocation() {
  return new Promise((resolve) => {
    if (!navigator.geolocation) return resolve(null)
    navigator.geolocation.getCurrentPosition(
      (pos) => resolve({ lat: pos.coords.latitude, lon: pos.coords.longitude }),
      () => resolve(null),
      { timeout: 6000, maximumAge: 30 * 60 * 1000 },
    )
  })
}

// Without a calendar, the day of the week and any trip are the best guide to what a
// day holds. The stylist is told this is a guess so it keeps the look versatile.
function inferOccasion(iso, trips, user) {
  if (tripOn(trips, iso)) return 'travel'
  const dow = parseDay(iso).getDay()
  if (dow === 0 || dow === 6) return 'weekend'
  return user?.preferences?.dresses_for?.includes('Work') ? 'office' : 'everyday'
}

export default function PlanPage() {
  const wardrobe = useStore((s) => s.wardrobe)
  const { trips, fetchTrips, deleteTrip } = useTrips()
  const { fetchWardrobe } = useWardrobe()
  const { goToNewTrip, gateOpen, missing, closeGate } = useNewTrip()

  const today = useMemo(() => isoDay(new Date()), [])
  const [month, setMonth] = useState(() => monthStart(isoDay(new Date())))
  const [openDay, setOpenDay] = useState(null)   // date whose sheet is open

  const [looks, setLooks] = useState({})          // date -> look
  const [outfitIndex, setOutfitIndex] = useState(0)
  const [status, setStatus] = useState('loading') // loading | generating | ready | empty | error
  const [error, setError] = useState('')
  const [forecast, setForecast] = useState({ city: '', days: [] })
  const [planning, setPlanning] = useState({})    // date -> true while a look is styled
  const [showAllPast, setShowAllPast] = useState(false)
  const [isPhone, setIsPhone] = useState(() => window.matchMedia('(max-width: 767px)').matches)
  const location = useRef(undefined)

  const byId = useMemo(() => Object.fromEntries(wardrobe.map((i) => [i.id, i])), [wardrobe])
  const todayLook = looks[today]
  const outfits = todayLook?.generated_outfits || []
  const outfit = outfits[outfitIndex] || outfits[0]
  const chosen = todayLook?.status === 'chosen' && todayLook?.chosen_outfit_index === outfitIndex

  async function where() {
    if (location.current === undefined) location.current = await getLocation()
    return location.current
  }

  // `auto` is Plan styling the day on its own: the server hands back a look that already
  // exists (or is being styled) instead of paying for a new one
  async function styleDay(iso, auto = false) {
    // Too few pieces to style from: don't ask the stylist at all
    const short = wardrobeShortfall(useStore.getState().wardrobe)
    if (Object.keys(short).length) {
      const err = new Error('wardrobe too small')
      err.response = { data: { detail: `Add ${shortfallText(short)} first, so PACK has enough to style a day.` } }
      throw err
    }
    const loc = await where()
    const isToday = iso === today
    const { data } = await api.post('/api/v1/daily/generate', {
      // Read from the store: on first load the trips arrive in the same tick
      occasion: inferOccasion(iso, useStore.getState().trips, useStore.getState().user),
      mood: null,
      date: iso,
      is_today: isToday,
      auto,
      lat: loc?.lat ?? null,
      lon: loc?.lon ?? null,
      context_note: 'No calendar is connected, so the occasion is a guess from the day of the week. Keep the looks versatile.',
    })
    setLooks((prev) => ({ ...prev, [iso]: data.data }))
    if (isToday) {
      setOutfitIndex(0)
      setStatus('ready')
    }
    return data.data
  }

  async function styleToday(auto = false) {
    setStatus('generating')
    setError('')
    try {
      await styleDay(today, auto)
      setOutfitIndex(0)
      setStatus('ready')
    } catch (err) {
      setError(err.response?.data?.detail || "PACK couldn't style your day just now.")
      setStatus('error')
    }
  }

  useEffect(() => {
    const query = window.matchMedia('(max-width: 767px)')
    const update = () => setIsPhone(query.matches)
    query.addEventListener('change', update)
    return () => query.removeEventListener('change', update)
  }, [])

  useEffect(() => {
    let cancelled = false
    async function load() {
      try {
        const [weekRes] = await Promise.all([
          api.get(`/api/v1/daily/days?start=${gridStart(monthStart(today))}&days=42`),
          fetchWardrobe(),
          fetchTrips(),
        ])
        if (cancelled) return
        const weekLooks = weekRes.data.data || {}
        setLooks(weekLooks)

        const existing = weekLooks[today]
        // Too few pieces to style from yet: point to the wardrobe instead of asking the
        // stylist (and paying) for a look it can't make well. A look already made stays.
        if (!existing && Object.keys(wardrobeShortfall(useStore.getState().wardrobe)).length) {
          setStatus('empty')
          return
        }
        if (existing) {
          setOutfitIndex(existing.chosen_outfit_index ?? 0)
          setStatus('ready')
        } else {
          await styleToday(true)
        }
      } catch {
        if (!cancelled) {
          setError("Couldn't load your plan. Check your connection and try again.")
          setStatus('error')
        }
      }
    }
    load()

    where().then(async (loc) => {
      if (!loc || cancelled) return
      try {
        const { data } = await api.get(`/api/v1/weather/forecast?lat=${loc.lat}&lon=${loc.lon}`)
        if (!cancelled) setForecast(data.data)
      } catch { /* the week still works without weather */ }
    })
    return () => { cancelled = true }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [today])

  async function wearThis() {
    try {
      const { data } = await api.post(`/api/v1/daily/${todayLook.id || todayLook.look_id}/choose`, { outfit_index: outfitIndex })
      setLooks((prev) => ({ ...prev, [today]: { ...prev[today], ...data.data, id: prev[today].id } }))
    } catch {
      setError("Couldn't save today's look. Try again.")
    }
  }

  function showAnother() {
    if (outfitIndex < outfits.length - 1) setOutfitIndex(outfitIndex + 1)
    else styleToday()
  }

  // Styling a day from the calendar or its sheet; errors go back to the caller
  async function planDay(iso) {
    setPlanning((p) => ({ ...p, [iso]: true }))
    try {
      return await styleDay(iso)
    } finally {
      setPlanning((p) => ({ ...p, [iso]: false }))
    }
  }

  async function chooseFor(iso, look, index) {
    const { data } = await api.post(`/api/v1/daily/${look.id || look.look_id}/choose`, { outfit_index: index })
    setLooks((prev) => ({ ...prev, [iso]: { ...prev[iso], ...data.data } }))
    if (iso === today) setOutfitIndex(index)
  }

  const closeDay = useCallback(() => setOpenDay(null), [])

  // Looks for other months load as the calendar moves
  useEffect(() => {
    if (month === monthStart(today)) return
    api.get(`/api/v1/daily/days?start=${gridStart(month)}&days=42`)
      .then(({ data }) => setLooks((prev) => ({ ...data.data, ...prev })))
      .catch(() => {})
  }, [month, today])

  // Trips: this month's sit on the calendar, later ones and past ones below
  const monthEnd = addDays(shiftMonth(month, 1), -1)
  const monthTrips = trips.filter((t) => t.start_date <= monthEnd && t.end_date >= month && t.end_date >= today)
    .sort((a, b) => a.start_date.localeCompare(b.start_date))
  const laterTrips = trips.filter((t) => t.start_date > addDays(shiftMonth(monthStart(today), 1), -1))
    .sort((a, b) => a.start_date.localeCompare(b.start_date))
  const pastTrips = trips.filter((t) => t.end_date < today)
    .sort((a, b) => b.end_date.localeCompare(a.end_date))
  // Phones show trips two to a row, so they get an even number before "See all"
  const previewCount = isPhone ? 4 : 3
  const visiblePast = showAllPast ? pastTrips : pastTrips.slice(0, previewCount)

  const fullDate = parseDay(today).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' })
  const shortDate = parseDay(today).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })
  const forecastByDay = Object.fromEntries((forecast.days || []).map((d) => [d.date, d]))
  const city = todayLook?.location || forecast.city
  // A look styled before location was shared has no weather; the forecast fills in
  const todayForecast = forecastByDay[today]
  const weatherChip = todayLook?.weather_summary
    || (todayForecast ? `${todayForecast.high_c}°C · ${todayForecast.condition}` : '')

  const lastPlannable = addDays(today, PLAN_AHEAD_DAYS)
  const calendarDays = Array.from({ length: 42 }, (_, i) => {
    const iso = addDays(gridStart(month), i)
    const d = parseDay(iso)
    const look = looks[iso]
    const fc = forecastByDay[iso]
    const inMonth = iso.slice(0, 7) === month.slice(0, 7)
    return {
      iso,
      date: d.getDate(),
      inMonth,
      isToday: iso === today,
      isPast: iso < today,
      plannable: inMonth && iso >= today && iso <= lastPlannable && status !== 'empty',
      planning: !!planning[iso],
      longLabel: d.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' }),
      weekday: d.toLocaleDateString('en-US', { weekday: 'long' }),
      weather: fc ? `${fc.high_c}° ${fc.condition.toLowerCase()}` : '',
      trip: tripOn(trips, iso),
      thumbs: !inMonth ? [] : outfitItems(look?.generated_outfits?.[look.chosen_outfit_index ?? 0], byId)
        .filter((p) => p.image_url).slice(0, 3),
    }
  })
  // A six-week grid can end with a whole week from the next month; drop it
  const visibleDays = calendarDays.slice(35).every((d) => !d.inMonth) ? calendarDays.slice(0, 35) : calendarDays
  const openDayInfo = openDay && calendarDays.find((d) => d.iso === openDay)

  function tripBarLabel(trip) {
    const share = packedShare(trip)
    return share === null ? 'Not packed yet' : `Bag ${share}% packed`
  }

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <div className={styles.headerText}>
          <p className={styles.label}>
            <span className={styles.desktopOnly}>Plan</span>
            <span className={styles.mobileOnly}>Plan · {shortDate}</span>
          </p>
          <h1 className={styles.headline}>
            <span className={styles.desktopOnly}>{fullDate}</span>
            <span className={styles.mobileOnly}>Today&apos;s look</span>
          </h1>
        </div>
        <button type="button" className={styles.btnPrimary} onClick={goToNewTrip}>Plan a trip</button>
      </header>

      {/* Today */}
      <section aria-label="Today" className={styles.today}>
        {status === 'empty' ? (
          <div className={styles.emptyToday}>
            <p className={styles.emptyHeadline}>Your wardrobe comes first.</p>
            <p className={styles.emptyText}>
              {wardrobe.length === 0
                ? 'Add at least 5 tops, 5 bottoms and 2 pairs of shoes, and PACK will have a look ready for you every morning.'
                : `Add ${shortfallText(wardrobeShortfall(wardrobe))} and PACK will have a look ready for you every morning.`}
            </p>
            <ForwardLink to="/wardrobe">Add your pieces</ForwardLink>
          </div>
        ) : (
          <>
            <div className={styles.collageWrap}>
              <LookCollage
                items={outfitItems(outfit, byId)}
                board={outfit?.board}
                loading={status === 'loading' || status === 'generating'}
                loadingText={status === 'loading' ? 'Opening your day...' : 'Styling your day...'}
              />
              {status === 'ready' && outfits.length > 1 && (
                <div className={styles.optionNav}>
                  <button
                    type="button"
                    className={styles.optionBtn}
                    onClick={() => setOutfitIndex(outfitIndex - 1)}
                    disabled={outfitIndex === 0}
                    aria-label="Previous option"
                  >
                    <Chevron direction="left" />
                  </button>
                  <p className={styles.optionCount} aria-live="polite">
                    Option {outfitIndex + 1} of {outfits.length}
                  </p>
                  <button
                    type="button"
                    className={styles.optionBtn}
                    onClick={() => setOutfitIndex(outfitIndex + 1)}
                    disabled={outfitIndex === outfits.length - 1}
                    aria-label="Next option"
                  >
                    <Chevron direction="right" />
                  </button>
                </div>
              )}
            </div>
            <div className={styles.todayInfo}>
              <p className={`${styles.label} ${styles.desktopOnly}`}>Today&apos;s look</p>
              {(weatherChip || city) && (
                <div className={styles.chips}>
                  {weatherChip && <span className={styles.chip}>{weatherChip}</span>}
                  {city && <span className={styles.chip}>{city}</span>}
                  {/* A calendar chip joins these once a calendar can be connected */}
                </div>
              )}

              {status === 'error' ? (
                <>
                  <p className={styles.errorText} role="alert">{error}</p>
                  <div className={styles.actions}>
                    <button type="button" className={styles.btnPrimary} onClick={() => styleToday(true)}>Try again</button>
                  </div>
                </>
              ) : (
                <>
                  {outfit?.claude_note && status === 'ready' && <p className={styles.note}>{outfit.claude_note}</p>}
                  {status === 'ready' && outfits.length > 0 && (
                    <>
                      <div className={styles.actions}>
                        <button type="button" className={styles.btnPrimary} onClick={wearThis} disabled={chosen}>
                          {chosen ? 'Wearing this' : 'Wear this'}
                        </button>
                        <button type="button" className={styles.btnOutline} onClick={showAnother}>
                          <span className={styles.desktopOnly}>Show another</span>
                          <span className={styles.mobileOnly}>Another</span>
                        </button>
                      </div>
                      {error && <p className={styles.errorText} role="alert">{error}</p>}
                      <Link to={`/plan/today?option=${outfitIndex}`} className={`${styles.btnOutline} ${styles.tweakBtn}`}>
                        <span className={styles.desktopOnly}>Tweak it: swap pieces or tell PACK</span>
                        <span className={styles.mobileOnly}>Tweak it</span>
                        <Chevron size={12} />
                      </Link>
                    </>
                  )}
                </>
              )}
            </div>
          </>
        )}
      </section>

      {/* The month, on paper. Every day opens into its plan. */}
      <section aria-label="Your calendar" className={styles.section}>
        <div className={styles.sectionTop}>
          <p className={styles.label}>Plan your days</p>
          <p className={`${styles.hint} ${styles.desktopOnly}`}>Tap a day to see its look or plan one</p>
        </div>
        <PlanCalendar
          monthLabel={parseDay(month).toLocaleDateString('en-US', { month: 'long', year: 'numeric' })}
          days={visibleDays}
          canGoBack={month > shiftMonth(monthStart(today), -1)}
          canGoForward={month < shiftMonth(monthStart(today), 1)}
          onPrev={() => setMonth(shiftMonth(month, -1))}
          onNext={() => setMonth(shiftMonth(month, 1))}
          onOpenDay={(iso) => setOpenDay(iso)}
        />

        {monthTrips.map((trip) => (
          <Link key={trip.id} to={`/trips/${trip.id}`} className={styles.tripBlock}>
            <span className={styles.tripBarName}>{trip.name}</span>
            <span className={styles.tripBarMeta}>
              {parseDay(trip.start_date).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })} to{' '}
              {parseDay(trip.end_date).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })} · {tripBarLabel(trip)} <Chevron size={12} />
            </span>
          </Link>
        ))}
      </section>

      {laterTrips.length > 0 && (
        <section aria-label="Upcoming trips" className={styles.section}>
          <p className={styles.label}>Coming up</p>
          <div className={styles.tripGrid}>
            {laterTrips.map((trip) => <TripCard key={trip.id} trip={trip} onDelete={deleteTrip} />)}
          </div>
        </section>
      )}

      {pastTrips.length > 0 && (
        <section aria-label="Past trips" className={styles.section}>
          <p className={styles.label}>Past trips</p>
          <div className={styles.tripGrid}>
            {visiblePast.map((trip) => <TripCard key={trip.id} trip={trip} onDelete={deleteTrip} past />)}
          </div>
          {/* Only when there are more trips than the first rows show */}
          {pastTrips.length > previewCount && (
            <button
              type="button"
              className={`${styles.btnOutline} ${styles.moreBtn}`}
              onClick={() => setShowAllPast((v) => !v)}
              aria-expanded={showAllPast}
            >
              {showAllPast ? 'Show fewer' : `Show ${pastTrips.length - previewCount} more`}
              <Chevron direction={showAllPast ? 'up' : 'down'} size={12} />
            </button>
          )}
        </section>
      )}

      {openDayInfo && (
        <DayPlanSheet
          day={openDayInfo}
          look={looks[openDay]}
          forecast={forecastByDay[openDay]}
          trip={openDayInfo.trip}
          byId={byId}
          styling={!!planning[openDay]}
          onStyle={planDay}
          onChoose={chooseFor}
          onClose={closeDay}
        />
      )}

      <AnimatePresence>
        {gateOpen && <WardrobeGateModal missing={missing} onClose={closeGate} />}
      </AnimatePresence>
    </div>
  )
}
