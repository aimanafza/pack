import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { getLocation, timezoneFields } from '../utils/location.js'
import { Link, Navigate, useLocation } from 'react-router-dom'
import { hasContent, useTripInProgress } from '../store/tripInProgress.js'
import TripDrafts from '../components/plan/TripDrafts.jsx'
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

// Without a calendar, the day of the week and any trip are the best guide to what a
// day holds. The stylist is told this is a guess so it keeps the look versatile.
function inferOccasion(iso, trips, user) {
  if (tripOn(trips, iso)) return 'travel'
  const dow = parseDay(iso).getDay()
  if (dow === 0 || dow === 6) return 'weekend'
  return user?.preferences?.dresses_for?.includes('Work') ? 'office' : 'everyday'
}

// Kept while the app is open, so coming back to Plan shows the day's look straight away
// and only refreshes quietly in the background. Reset when the day changes.
const planCache = { today: '', looks: null, forecast: null, here: null, outfitIndex: 0 }

// A trip being planned when the member left for another page: Plan reopens it.
// Not after Back from New trip, which saves it to drafts instead.
export default function PlanPage() {
  const { state } = useLocation()
  const [resume] = useState(() => {
    const trip = useTripInProgress.getState()
    return !state?.leftNewTrip && !trip.drafted && hasContent(trip.current())
  })
  if (resume) return <Navigate to="/trips/new" replace />
  return <PlanBody />
}

function PlanBody() {
  const wardrobe = useStore((s) => s.wardrobe)
  const { trips, fetchTrips, deleteTrip } = useTrips()
  const { fetchWardrobe } = useWardrobe()
  const { goToNewTrip, gateOpen, missing, closeGate } = useNewTrip()

  const today = useMemo(() => isoDay(new Date()), [])
  const [month, setMonth] = useState(() => monthStart(isoDay(new Date())))
  const [openDay, setOpenDay] = useState(null)   // date whose sheet is open

  const cached = planCache.today === today && planCache.looks ? planCache : null
  // Location switched off in Settings since the last visit: don't show its weather
  const locationOff = useStore.getState().user?.location_on === false
  const [looks, setLooks] = useState(() => cached?.looks || {})          // date -> look
  const [outfitIndex, setOutfitIndex] = useState(() => cached?.outfitIndex || 0)
  // loading | generating | ready | empty | error
  const [status, setStatus] = useState(() => (cached?.looks?.[today] ? 'ready' : 'loading'))
  const [error, setError] = useState('')
  const [forecast, setForecast] = useState(() => (!locationOff && cached?.forecast) || { city: '', days: [] })
  const [here, setHere] = useState(() => (!locationOff && cached?.here) || null)          // where the weather is for
  const [planning, setPlanning] = useState({})    // date -> true while a look is styled
  const [showAllPast, setShowAllPast] = useState(false)
  const [isPhone, setIsPhone] = useState(() => window.matchMedia('(max-width: 767px)').matches)
  const location = useRef(undefined)
  // Days changed on this page (picked, styled). A slower load that started before the
  // change must not put the older copy back, so these days keep what's on screen.
  const changedHere = useRef(new Set())
  const keepChanged = (fresh) => (prev) => {
    const next = { ...prev, ...fresh }
    for (const iso of changedHere.current) if (prev[iso]) next[iso] = prev[iso]
    return next
  }

  useEffect(() => {
    Object.assign(planCache, { today, looks, forecast, here, outfitIndex })
  }, [today, looks, forecast, here, outfitIndex])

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
      ...timezoneFields(),
      context_note: 'No calendar is connected, so the occasion is a guess from the day of the week. Keep the looks versatile.',
    })
    changedHere.current.add(iso)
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
          api.get('/api/v1/daily/days', { params: { start: gridStart(monthStart(today)), days: 42, ...timezoneFields() } }),
          fetchWardrobe(),
          fetchTrips(),
        ])
        if (cancelled) return
        const weekLooks = weekRes.data.data || {}
        setLooks(keepChanged(weekLooks))

        const existing = weekLooks[today]
        // Too few pieces to style from yet: point to the wardrobe instead of asking the
        // stylist (and paying) for a look it can't make well. A look already made stays.
        if (!existing && Object.keys(wardrobeShortfall(useStore.getState().wardrobe)).length) {
          setStatus('empty')
          return
        }
        if (existing) {
          // Coming back keeps the option they were looking at
          if (!cached) setOutfitIndex(existing.chosen_outfit_index ?? 0)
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

    where().then((loc) => { if (loc && !cancelled) setHere(loc) })
    return () => { cancelled = true }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [today])

  // Weather for every day from today to the end of the month on screen: the forecast
  // for the next 16 days, then the typical weather for that date. Fetched again as
  // the person moves to later months, and kept for months already seen.
  useEffect(() => {
    if (!here) return
    const until = addDays(gridStart(month), 41)
    if (until < today) return
    let cancelled = false
    api.get(`/api/v1/weather/forecast?lat=${here.lat}&lon=${here.lon}&until=${until}`)
      .then(({ data }) => {
        if (cancelled) return
        setForecast((prev) => {
          const byDate = Object.fromEntries((prev.days || []).map((d) => [d.date, d]))
          for (const d of data.data.days || []) byDate[d.date] = d
          return {
            city: data.data.city || prev.city,
            days: Object.values(byDate).sort((a, b) => a.date.localeCompare(b.date)),
          }
        })
      })
      .catch(() => { /* the calendar still works without weather */ })
    return () => { cancelled = true }
  }, [here, month, today])

  async function wearThis() {
    try {
      const { data } = await api.post(`/api/v1/daily/${todayLook.id || todayLook.look_id}/choose`, { outfit_index: outfitIndex })
      changedHere.current.add(today)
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
    changedHere.current.add(iso)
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

  // "See all" on Profile opens /plan#past-trips and lands straight on Past trips. The
  // today look and calendar above can still be loading, so the heading is held in place
  // while they fill in, until the person scrolls themselves.
  const { hash, state: routeState } = useLocation()
  // Just back from New trip: say where the trip went
  const draftNote = {
    saved: 'Your trip is saved in Drafts. Continue it any time.',
    failed: "Your trip couldn't be saved to Drafts. It's still open on New trip.",
  }[routeState?.draftNote] || ''
  // Said once: a reload or coming back later doesn't repeat it
  useEffect(() => {
    if (routeState?.draftNote) window.history.replaceState({ ...window.history.state, usr: null }, '')
  }, [routeState])
  const landedOn = useRef('')
  const pastShown = pastTrips.length > 0
  // Before paint, so the first frame is already at Past trips
  useLayoutEffect(() => {
    if (hash !== '#past-trips' || !pastShown || landedOn.current === hash) return
    landedOn.current = hash
    const land = () => document.getElementById('past-trips')?.scrollIntoView({ block: 'start' })
    land()
    const observer = new ResizeObserver(land)
    observer.observe(document.body)
    const release = () => {
      observer.disconnect()
      window.removeEventListener('wheel', release)
      window.removeEventListener('touchstart', release)
      window.removeEventListener('keydown', release)
    }
    window.addEventListener('wheel', release, { passive: true })
    window.addEventListener('touchstart', release, { passive: true })
    window.addEventListener('keydown', release)
    const timer = setTimeout(release, 4000)
    return () => { clearTimeout(timer); release() }
  }, [hash, pastShown])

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
      // "~" marks typical weather for the date, past the 16-day forecast
      weather: fc && iso >= today ? `${fc.source === 'typical' ? '~' : ''}${fc.high_c}° ${fc.condition.toLowerCase()}` : '',
      weatherTypical: fc?.source === 'typical',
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
                ? 'Add at least 4 tops, 2 bottoms and a pair of shoes, and PACK will have a look ready for you every morning.'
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
                </div>
              )}
              {todayLook?.calendar_events?.length > 0 && (
                <div className={styles.dayEvents}>
                  <p className={styles.dayEventsLabel}>Dressed for your calendar</p>
                  <ul>
                    {todayLook.calendar_events.slice(0, 4).map((line) => <li key={line}>{line}</li>)}
                  </ul>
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

      <TripDrafts note={draftNote} noteIsError={routeState?.draftNote === 'failed'} />

      {laterTrips.length > 0 && (
        <section aria-label="Upcoming trips" className={styles.section}>
          <p className={styles.label}>Coming up</p>
          <div className={styles.tripGrid}>
            {laterTrips.map((trip) => <TripCard key={trip.id} trip={trip} onDelete={deleteTrip} />)}
          </div>
        </section>
      )}

      {pastTrips.length > 0 && (
        <section id="past-trips" aria-label="Past trips" className={`${styles.section} ${styles.pastSection}`}>
          <div className={styles.sectionHead}>
            <p className={styles.label}>Past trips</p>
            <button type="button" className={`${styles.btnPrimary} ${styles.newTripBtn}`} onClick={goToNewTrip}>
              New trip +
            </button>
          </div>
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
