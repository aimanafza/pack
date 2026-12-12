import { useEffect } from 'react'
import { useLocation } from 'react-router-dom'
import useStore from '../../store/index.js'
import { IDLE_MS, hasContent, useTripInProgress } from '../../store/tripInProgress.js'

const CHECK_EVERY = 30 * 1000
const TOUCH_EVERY = 15 * 1000

// Watches for ten minutes without activity anywhere in PACK while a trip is being
// planned, then moves the trip to drafts. Also catches a trip left when the app was
// closed: the check runs as soon as PACK opens again.
export default function TripDraftWatcher() {
  const { pathname } = useLocation()
  const userId = useStore((s) => s.user?.id)

  // Any tap or key press counts as activity (noted at most every 15 seconds)
  useEffect(() => {
    let last = 0
    const active = () => {
      const now = Date.now()
      if (now - last < TOUCH_EVERY) return
      last = now
      useTripInProgress.getState().touch()
    }
    window.addEventListener('pointerdown', active, { passive: true })
    window.addEventListener('keydown', active)
    return () => {
      window.removeEventListener('pointerdown', active)
      window.removeEventListener('keydown', active)
    }
  }, [])

  useEffect(() => {
    if (!userId) return undefined
    let busy = false
    async function check() {
      const trip = useTripInProgress.getState()
      const form = trip.current()
      if (!form || busy) return
      const onNewTrip = window.location.pathname === '/trips/new'
      if (trip.drafted) {
        // Already in drafts and left alone: Plan no longer reopens it
        if (!onNewTrip) trip.clear()
        return
      }
      if (!hasContent(form) || Date.now() - trip.lastActive < IDLE_MS) return
      busy = true
      try {
        await trip.moveToDrafts()
        // Still on New trip: the form stays, and carries on the same draft
        if (!onNewTrip) trip.clear()
      } catch { /* offline: tries again on the next check */ }
      busy = false
    }
    check()
    const timer = setInterval(check, CHECK_EVERY)
    return () => clearInterval(timer)
  }, [userId, pathname])

  return null
}
