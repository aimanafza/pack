import { create } from 'zustand'
import api from '../utils/api.js'
import { resizeImage } from '../utils/resizeImage.js'
import { missingField } from '../utils/itemFields.js'
import { isHeic, isImageFile, normalizeImage } from '../utils/images.js'

// Bulk upload lives here, not in the review page, so photos keep uploading and the
// review keeps its progress while the user moves around the app. The server holds the
// drafts themselves; this store tracks what's on its way and polls while Claude reads.

const POLL_MS = 2500
const UPLOAD_CONCURRENCY = 3
export const IN_PROGRESS = ['uploading', 'queued', 'reading', 'saving']
export const EDITABLE = ['ready', 'failed', 'save_failed']

export const EMPTY_FIELDS = {
  name: '', category: '', subcategory: '', color: [], fabric: '',
  formality: [], occasions: [], season: [], notes: '', weight_grams: 0,
}

const fromDraft = (d) => ({
  draftId: d.id,
  batchId: d.batch_id,
  status: d.status,
  fields: d.fields,
  error: d.error,
  image_url: d.image_url,
  split_from: d.split_from || '',
  photo_advice: d.photo_advice || '',
  box: d.box || [],
  studio_url: d.studio_url || '',
  use_studio: !!d.use_studio,
  studio_left: d.studio_left ?? 3,
})

// The photo a card shows: a piece cut from an outfit photo shows its own part of it
// (from the server), anything else the local copy while it's still around
export const photoOf = (item) => (
  item.use_studio && item.studio_url ? item.studio_url
    : item.split_from || item.cropped ? item.image_url
    : item.previewUrl || item.image_url
)

const plural = (n, word) => `${n} ${n === 1 ? word : `${word}s`}`

// When a draft was created, for newest-first ordering (the server sends naive UTC)
const draftTime = (d) => Date.parse(`${String(d.created_at).slice(0, 23)}Z`) || 0

// Counts the review page and the wardrobe banner both show
export function summarise(items) {
  const read = items.filter((i) => EDITABLE.includes(i.status))
  return {
    total: items.length,
    inProgress: items.filter((i) => IN_PROGRESS.includes(i.status)).length,
    uploading: items.filter((i) => i.status === 'uploading').length,
    saving: items.filter((i) => i.status === 'saving').length,
    read: read.length,
    complete: read.filter((i) => !missingField(i.fields)).length,
    failedUploads: items.filter((i) => i.status === 'upload_failed').length,
  }
}

// Run `worker` over `list`, at most `limit` at a time
async function inPool(list, limit, worker) {
  let next = 0
  const lanes = Array.from({ length: Math.min(limit, list.length) }, async () => {
    while (next < list.length) {
      const index = next++
      await worker(list[index])
    }
  })
  await Promise.all(lanes)
}

// How far the current "add to wardrobe" has got. Saved drafts drop out of the server's
// list, so a draft we're adding that's no longer listed has landed in the wardrobe.
function trackAdding(adding, byId) {
  if (!adding) return {}
  let added = 0
  let failed = 0
  for (const id of adding.ids) {
    const d = byId.get(id)
    if (!d || d.status === 'saved') added++
    else if (d.status === 'save_failed') failed++
  }
  if (added + failed < adding.total) return { adding: { ...adding, added, failed } }
  const notice = failed === 0
    ? `Added ${plural(added, 'piece')} to your wardrobe.`
    : `Added ${plural(added, 'piece')} to your wardrobe. ${plural(failed, 'piece')} didn't make it; tap Add to try again.`
  return { adding: null, notice, addedAt: Date.now() }
}

// Batches with photos still uploading. Their drafts arrive through each upload's own
// response, so a poll that sees them first mustn't add them too (that would show a photo twice).
const uploadingBatches = new Map()
let pollTimer = null

function warnBeforeLeaving(e) {
  e.preventDefault()
  e.returnValue = ''
}

const useBulkUpload = create((set, get) => ({
  items: [],
  loaded: false,
  notice: '',
  // The batch being added to the wardrobe right now: which drafts, and how many have landed
  adding: null,
  // Bumped when items land in the wardrobe, so the wardrobe page knows to reload
  addedAt: 0,

  setNotice: (notice) => set({ notice }),

  updateItem: (key, patch) => set((s) => ({ items: s.items.map((i) => (i.key === key ? { ...i, ...patch } : i)) })),

  // Server drafts update the cards we have and add any we don't (from an earlier visit)
  mergeDrafts: (drafts) => set((s) => {
    const byId = new Map(drafts.map((d) => [d.id, d]))
    const progress = trackAdding(s.adding, byId)
    const known = new Set(s.items.map((i) => i.draftId).filter(Boolean))
    const items = s.items
      // Drafts gone from the server (saved, expired or removed elsewhere) leave too. Not while
      // their batch is still uploading: a poll sent just before an upload finished won't list it yet.
      .filter((i) => !i.draftId || byId.has(i.draftId) || uploadingBatches.has(i.batchId))
      .map((i) => (i.draftId ? { ...i, ...fromDraft(byId.get(i.draftId)) } : i))
    for (const d of drafts) {
      if (known.has(d.id) || uploadingBatches.has(d.batch_id) || d.status === 'saved') continue
      items.push({ key: d.id, sortTime: draftTime(d), ...fromDraft(d) })
    }
    return { items, loaded: true, ...progress }
  }),

  refresh: async () => {
    try {
      const { data } = await api.get('/api/v1/drafts/')
      get().mergeDrafts(data.data)
    } catch {
      if (!get().loaded) set({ loaded: true, notice: "We couldn't load your uploads. Refresh to try again." })
    }
    get().syncPolling()
  },

  // Poll only while Claude is still reading or items are still being added
  syncPolling: () => {
    const reading = get().items.some((i) => ['queued', 'reading', 'saving'].includes(i.status))
    if (reading && !pollTimer) {
      pollTimer = setInterval(() => get().refresh(), POLL_MS)
    } else if (!reading && pollTimer) {
      clearInterval(pollTimer)
      pollTimer = null
    }
  },

  uploadOne: async (item) => {
    let file = item.file
    try {
      // iPhone photos (HEIC) become JPEGs here, card by card, so every card shows from the
      // moment the photos are picked instead of after the slowest conversion
      if (isHeic(file)) {
        file = await normalizeImage(file)
        get().updateItem(item.key, { file, previewUrl: URL.createObjectURL(file) })
      }
    } catch (err) {
      get().updateItem(item.key, { status: 'upload_failed', error: err.message })
      return
    }
    try {
      const fd = new FormData()
      fd.append('batch_id', item.batchId)
      fd.append('image', await resizeImage(file))
      const { data } = await api.post('/api/v1/drafts/', fd, { headers: { 'Content-Type': 'multipart/form-data' } })
      get().updateItem(item.key, { ...fromDraft(data.data), file: null })
    } catch (err) {
      get().updateItem(item.key, {
        status: 'upload_failed',
        error: err.response?.data?.detail || "That photo didn't upload. Check your connection and retry.",
      })
      if (err.response?.status === 429) set({ notice: err.response.data.detail })
    }
    get().syncPolling()
  },

  startUploads: async (fileList) => {
    // Cards appear straight away; iPhone photos are converted as each one uploads
    const files = [...(fileList || [])].filter(isImageFile)
    if (files.length === 0) return
    set({ notice: '' })

    let allowed = files.length
    try {
      const { data } = await api.get('/api/v1/wardrobe/usage')
      const usage = data.data
      // Review has no item limit (that applies when pieces are added); only the batch
      // size and this month's autofill reads cap how many photos go in
      allowed = Math.min(files.length, usage.batch_max)
      // Review still takes them all; adding is what the wardrobe size limits, so say it now
      const room = usage.wardrobe ? Math.max(0, usage.wardrobe.max - usage.wardrobe.count) : Infinity
      const roomNote = room === 0
        ? `Your wardrobe is full at ${usage.wardrobe.max} pieces. Remove one you don't wear before adding these.`
        : room < allowed
          ? `Your wardrobe has room for ${room} more ${room === 1 ? 'piece' : 'pieces'}, so add the ones you wear most.`
          : ''
      if (allowed === 0) {
        set({ notice: `PACK has filled in ${usage.photo_reads.limit} photos for you this month. It can fill in more from ${usage.resets_label}.` })
        return
      }
      if (allowed < files.length) {
        set({
          notice: usage.photo_reads.left < usage.photos_per_batch
            ? `PACK can fill in ${plural(allowed, 'more photo')} this month, so we kept the first ${allowed}.`
            : `One upload can hold up to ${usage.photos_per_batch} photos, so we kept the first ${allowed}.`,
        })
      } else if (roomNote) {
        set({ notice: roomNote })
      }
    } catch {
      // Usage couldn't load: the server still enforces the limits photo by photo
    }

    const batchId = crypto.randomUUID()
    const startedAt = Date.now()
    const placeholders = files.slice(0, allowed).map((file, i) => ({
      key: `local-${batchId}-${i}`,
      // Newest batch on top; within it, the order the photos were picked
      sortTime: startedAt - i,
      batchId,
      status: 'uploading',
      fields: EMPTY_FIELDS,
      error: '',
      // Chrome can't show HEIC, so those cards wait for their converted copy
      previewUrl: isHeic(file) ? '' : URL.createObjectURL(file),
      file,
    }))
    set((s) => ({ items: [...s.items, ...placeholders], loaded: true }))

    uploadingBatches.set(batchId, placeholders.length)
    window.addEventListener('beforeunload', warnBeforeLeaving)
    try {
      await inPool(placeholders, UPLOAD_CONCURRENCY, (item) => get().uploadOne(item))
    } finally {
      uploadingBatches.delete(batchId)
      if (uploadingBatches.size === 0) window.removeEventListener('beforeunload', warnBeforeLeaving)
    }
  },

  retryUpload: (key) => {
    const item = get().items.find((i) => i.key === key)
    if (!item?.file) return
    get().updateItem(key, { status: 'uploading', error: '' })
    get().uploadOne(item)
  },

  // Gone from the screen straight away; back with a note if the server says no
  removeItem: async (key) => {
    const item = get().items.find((i) => i.key === key)
    if (!item) return
    set((s) => ({ items: s.items.filter((i) => i.key !== key) }))
    if (item.draftId) {
      try {
        await api.delete(`/api/v1/drafts/${item.draftId}`)
      } catch (err) {
        set((s) => ({
          items: [...s.items, item],
          notice: err.response?.data?.detail || "That photo wasn't removed. Try again.",
        }))
        return
      }
    }
    if (item.previewUrl) URL.revokeObjectURL(item.previewUrl)
  },

  // Several at once, chosen with Select on the review screen
  removeItems: async (keys) => {
    const chosen = get().items.filter((i) => keys.includes(i.key) && !['saving', 'uploading'].includes(i.status))
    if (!chosen.length) return
    const gone = new Set(chosen.map((i) => i.key))
    set((s) => ({ items: s.items.filter((i) => !gone.has(i.key)), notice: '' }))
    const draftIds = chosen.map((i) => i.draftId).filter(Boolean)
    if (draftIds.length) {
      try {
        await api.post('/api/v1/drafts/discard', { draft_ids: draftIds })
      } catch (err) {
        set((s) => ({
          items: [...s.items, ...chosen],
          notice: err.response?.data?.detail || "Those photos weren't removed. Try again.",
        }))
        return
      }
    }
    chosen.forEach((i) => i.previewUrl && URL.revokeObjectURL(i.previewUrl))
  },

  // Add every complete, read piece to the wardrobe. The server saves them a few at a
  // time with the background removed; polling shows each one landing.
  // Every finished piece, or only the ones chosen with Select
  addToWardrobe: async (keys = null) => {
    const ready = get().items.filter((i) => EDITABLE.includes(i.status) && !missingField(i.fields)
      && (!keys || keys.includes(i.key)))
    if (ready.length === 0) return
    set({ notice: '' })
    try {
      await api.post('/api/v1/drafts/confirm', { draft_ids: ready.map((i) => i.draftId) })
    } catch (err) {
      set({ notice: err.response?.data?.detail || "Those pieces weren't added. Check your connection and try again." })
      return
    }
    const ids = new Set(ready.map((i) => i.draftId))
    set((s) => ({
      items: s.items.map((i) => (ids.has(i.draftId) ? { ...i, status: 'saving', error: '' } : i)),
      adding: { ids, total: ids.size, added: 0, failed: 0 },
    }))
    get().syncPolling()
  },

  saveFields: async (key, fields) => {
    const item = get().items.find((i) => i.key === key)
    const { data } = await api.patch(`/api/v1/drafts/${item.draftId}`, fields)
    get().updateItem(key, { fields: data.data.fields })
  },

  // Studio shot of a piece in review, made before it's added; up to 3 regenerations
  makeStudioShot: async (key) => {
    const item = get().items.find((i) => i.key === key)
    const { data } = await api.post(`/api/v1/drafts/${item.draftId}/studio`)
    get().updateItem(key, fromDraft(data.data))
  },

  // Which photo the piece keeps: the studio shot or their own
  chooseStudio: async (key, use) => {
    const item = get().items.find((i) => i.key === key)
    get().updateItem(key, { use_studio: use })
    try {
      await api.patch(`/api/v1/drafts/${item.draftId}/studio`, { use })
    } catch (err) {
      get().updateItem(key, { use_studio: !use })
      throw err
    }
  },

  // The member cropped the photo: the crop replaces it, details stay
  cropPhoto: async (key, file) => {
    const item = get().items.find((i) => i.key === key)
    const fd = new FormData()
    fd.append('image', file)
    const { data } = await api.post(`/api/v1/drafts/${item.draftId}/photo`, fd)
    get().updateItem(key, { ...fromDraft(data.data), cropped: true })
  },

  // On logout: the next person mustn't see these
  reset: () => {
    if (pollTimer) clearInterval(pollTimer)
    pollTimer = null
    uploadingBatches.clear()
    window.removeEventListener('beforeunload', warnBeforeLeaving)
    get().items.forEach((i) => i.previewUrl && URL.revokeObjectURL(i.previewUrl))
    set({ items: [], loaded: false, notice: '', adding: null })
  },
}))

export default useBulkUpload
