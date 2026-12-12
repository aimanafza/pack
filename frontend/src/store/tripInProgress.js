import { create } from 'zustand'
import api from '../utils/api.js'
import useStore from './index.js'

// The trip being planned on New trip. It survives moving around PACK (and a reload),
// so Plan reopens it where the member left off. After ten minutes with no activity it
// moves to their drafts on Plan.

const KEY = 'pack.tripInProgress'
export const IDLE_MS = 10 * 60 * 1000

function load() {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) || 'null')
    if (saved && typeof saved === 'object') return saved
  } catch { /* private mode or bad data */ }
  return {}
}

function keep(state) {
  try {
    if (!state.form) localStorage.removeItem(KEY)
    else {
      const { userId, form, draftId, drafted, lastActive } = state
      localStorage.setItem(KEY, JSON.stringify({ userId, form, draftId, drafted, lastActive }))
    }
  } catch { /* storage full or private mode: it still lasts while the app is open */ }
}

// Anything worth keeping? An untouched form isn't a draft.
export function hasContent(form) {
  if (!form) return false
  return Boolean(
    form.name?.trim() || form.destination?.trim() || form.startDate || form.endDate ||
    form.occasions?.length || form.notes?.trim() || form.bags?.length || form.anchorItems?.length ||
    form.reservedItems?.length || form.itinerary || form.packingRules?.length ||
    form.inspirationCount,
  )
}

const saved = load()

export const useTripInProgress = create((set, get) => ({
  userId: saved.userId || null,
  form: saved.form || null,
  draftId: saved.draftId || null,
  drafted: !!saved.drafted,          // saved to drafts and untouched since
  lastActive: saved.lastActive || Date.now(),
  // Photos stay in memory only: too large to keep on the device or in a draft
  inspirationFiles: [],
  inspirationPreviews: [],

  // The form for the signed-in member, or null
  current() {
    const { userId, form } = get()
    const me = useStore.getState().user?.id
    return form && me && userId === me ? form : null
  },

  // Called as the form changes
  update(form, photos) {
    const next = {
      userId: useStore.getState().user?.id || null,
      form,
      drafted: false,
      lastActive: Date.now(),
      ...(photos || {}),
    }
    set(next)
    keep({ ...get(), ...next })
  },

  touch() {
    if (!get().form) return
    set({ lastActive: Date.now() })
    keep(get())
  },

  // Save to drafts: a new draft, or the one this trip came from
  async moveToDrafts() {
    const { form, draftId } = get()
    if (!hasContent(form)) return null
    const body = { form: { ...form, inspirationCount: get().inspirationFiles.length || form.inspirationCount || 0 } }
    const { data } = draftId
      ? await api.put(`/api/v1/trip-drafts/${draftId}`, body)
      : await api.post('/api/v1/trip-drafts', body)
    set({ draftId: data.data.id, drafted: true })
    keep(get())
    return data.data
  },

  // Carry on a saved draft
  open(draft) {
    const next = {
      userId: useStore.getState().user?.id || null,
      form: draft.form,
      draftId: draft.id,
      drafted: false,
      lastActive: Date.now(),
      inspirationFiles: [],
      inspirationPreviews: [],
    }
    set(next)
    keep(next)
  },

  clear() {
    set({ form: null, draftId: null, drafted: false, inspirationFiles: [], inspirationPreviews: [] })
    keep({ form: null })
  },
}))
