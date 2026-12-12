import { create } from 'zustand'
import useStore from '../store/index.js'

// Every place PACK needs the member's location goes through getLocation(). Before the
// browser's own permission prompt appears, PACK explains why it asks: testers asked
// "why does it need my location?" when the browser asked on its own.

const OK_KEY = 'pack.location.ok'           // they shared it before
const DECLINED_KEY = 'pack.location.notNow' // when they last said Not now
const ASK_AGAIN_AFTER = 7 * 24 * 60 * 60 * 1000

// The explanation sheet's state; <LocationExplainer /> renders it
export const useLocationAsk = create((set) => ({
  open: false,
  resolve: null,
  ask: () => new Promise((resolve) => set({ open: true, resolve })),
  answer: (yes) => set((state) => {
    state.resolve?.(yes)
    return { open: false, resolve: null }
  }),
}))

// Turned off in Settings: PACK doesn't read the location at all
export function locationTurnedOff() {
  return useStore.getState().user?.location_on === false
}

export async function permissionState() {
  try {
    const status = await navigator.permissions?.query({ name: 'geolocation' })
    return status?.state || 'prompt'
  } catch {
    return 'prompt'
  }
}

function position() {
  return new Promise((resolve) => {
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        try { localStorage.setItem(OK_KEY, '1') } catch { /* private mode */ }
        resolve({ lat: pos.coords.latitude, lon: pos.coords.longitude })
      },
      () => resolve(null),
      { timeout: 8000, maximumAge: 30 * 60 * 1000 },
    )
  })
}

let pending = null

// The member's location, or null. `explain: false` reads it only if already allowed
// (for background refreshes that shouldn't interrupt anyone).
export function getLocation({ explain = true } = {}) {
  if (!navigator.geolocation || locationTurnedOff()) return Promise.resolve(null)
  if (pending) return pending
  pending = (async () => {
    const state = await permissionState()
    if (state === 'denied') return null
    let sharedBefore = false
    try { sharedBefore = localStorage.getItem(OK_KEY) === '1' } catch { /* private mode */ }
    if (state === 'granted' || sharedBefore) return position()
    if (!explain) return null
    try {
      const last = Number(localStorage.getItem(DECLINED_KEY) || 0)
      if (Date.now() - last < ASK_AGAIN_AFTER) return null
    } catch { /* private mode */ }
    const yes = await useLocationAsk.getState().ask()
    if (!yes) {
      try { localStorage.setItem(DECLINED_KEY, String(Date.now())) } catch { /* private mode */ }
      return null
    }
    return position()
  })().finally(() => { pending = null })
  return pending
}

// After the member chooses to share from a button (onboarding, Settings), skip the sheet
export function shareLocationNow() {
  try { localStorage.removeItem(DECLINED_KEY) } catch { /* private mode */ }
  return navigator.geolocation ? position() : Promise.resolve(null)
}

// The member's timezone, so their calendar is read for their own day
export function timezoneFields() {
  let tz = ''
  try { tz = Intl.DateTimeFormat().resolvedOptions().timeZone || '' } catch { /* old browser */ }
  return { tz, tz_offset: new Date().getTimezoneOffset() }
}
