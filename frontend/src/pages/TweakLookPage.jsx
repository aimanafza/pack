import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import api from '../utils/api.js'
import useStore from '../store/index.js'
import { useWardrobe } from '../hooks/useWardrobe.js'
import LookCollage from '../components/daily/LookCollage.jsx'
import WardrobePickerModal from '../components/trips/WardrobePickerModal.jsx'
import BackLink from '../components/ui/BackLink.jsx'
import ForwardLink from '../components/ui/ForwardLink.jsx'
import { isoDay, outfitItems } from '../utils/planDays.js'
import styles from './TweakLookPage.module.css'
import { IMAGE_ACCEPT, normalizeImage } from '../utils/images.js'

const SLOT_LABELS = { outerwear: 'Outerwear', top: 'Top', dress: 'Dress', bottom: 'Bottom', shoes: 'Shoes' }
const QUICK_ASKS = ['Warmer', 'More dressed up', 'More comfortable', "Use something I haven't worn lately"]
const MAX_INSPIRATION = 3

// Tweak today's look: swap pieces slot by slot, or tell PACK what to change.
// Every change saves straight away, so "Wear this look" only has to pick it.
export default function TweakLookPage() {
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const wardrobe = useStore((s) => s.wardrobe)
  const { fetchWardrobe } = useWardrobe()
  const today = useMemo(() => isoDay(new Date()), [])

  const [look, setLook] = useState(null)
  const [index, setIndex] = useState(Number(params.get('option')) || 0)
  const [status, setStatus] = useState('loading') // loading | ready | empty | error
  const [error, setError] = useState('')
  const [mode, setMode] = useState('swap')
  const [alternatives, setAlternatives] = useState({}) // slot -> pieces
  const [picker, setPicker] = useState(null)          // slot whose "All" picker is open
  const [saving, setSaving] = useState(false)
  const [draft, setDraft] = useState('')
  const [sending, setSending] = useState(false)
  const [attachments, setAttachments] = useState([])
  const [uploading, setUploading] = useState(false)
  const fileRef = useRef(null)
  const threadRef = useRef(null)

  const byId = useMemo(() => Object.fromEntries(wardrobe.map((i) => [i.id, i])), [wardrobe])
  const outfit = look?.generated_outfits?.[index]
  const pieces = outfitItems(outfit, byId)
  const hasDress = pieces.some((p) => p.category === 'dress')
  const slots = hasDress ? ['outerwear', 'dress', 'shoes'] : ['outerwear', 'top', 'bottom', 'shoes']
  const thread = (look?.tweak_chat || []).filter((m) => m.outfit_index === index)
  const lookId = look?.id || look?.look_id

  useEffect(() => {
    async function load() {
      try {
        const [{ data }] = await Promise.all([
          api.get(`/api/v1/daily/today?date=${today}`),
          fetchWardrobe(),
        ])
        if (!data.data) {
          setStatus('empty')
          return
        }
        setLook(data.data)
        if (!params.get('option')) setIndex(data.data.chosen_outfit_index ?? 0)
        setStatus('ready')
      } catch {
        setError("Couldn't open today's look. Check your connection and try again.")
        setStatus('error')
      }
    }
    load()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [today])

  // Fresh suggestions for every slot whenever the look changes
  const outfitKey = outfit?.item_ids?.join(',')
  useEffect(() => {
    if (!lookId || !outfit) return
    let cancelled = false
    Promise.all(slots.map((slot) =>
      api.get(`/api/v1/daily/${lookId}/alternatives?slot=${slot}&outfit_index=${index}`)
        .then(({ data }) => [slot, data.data])
        .catch(() => [slot, []]),
    )).then((pairs) => { if (!cancelled) setAlternatives(Object.fromEntries(pairs)) })
    return () => { cancelled = true }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lookId, index, outfitKey, hasDress])

  useEffect(() => {
    threadRef.current?.scrollTo({ top: threadRef.current.scrollHeight })
  }, [thread.length, sending])

  async function saveIds(ids) {
    const previous = look
    // Show the change at once; put it back if saving fails
    setLook((l) => {
      const outfits = [...l.generated_outfits]
      const names = ids.map((id) => byId[id]?.name || '')
      const urls = ids.map((id) => byId[id]?.image_url || '')
      outfits[index] = { ...outfits[index], item_ids: ids, item_names: names, item_image_urls: urls, claude_note: '', edited: true }
      return { ...l, generated_outfits: outfits }
    })
    setSaving(true)
    setError('')
    try {
      const { data } = await api.patch(`/api/v1/daily/${lookId}/outfits/${index}`, { item_ids: ids })
      setLook(data.data)
    } catch {
      setLook(previous)
      setError("Couldn't save that swap. Try again.")
    } finally {
      setSaving(false)
    }
  }

  // Board positions save in the background; the board already shows them
  async function saveBoard(board) {
    setLook((l) => {
      const outfits = [...l.generated_outfits]
      outfits[index] = { ...outfits[index], board }
      return { ...l, generated_outfits: outfits }
    })
    try {
      await api.put(`/api/v1/daily/${lookId}/outfits/${index}/board`, { board })
    } catch {
      setError("Couldn't save your arrangement. It will reset when you leave.")
    }
  }

  function swap(slot, pieceId) {
    const ids = outfit.item_ids.filter((id) => (byId[id]?.category || pieces.find((p) => p.id === id)?.category) !== slot)
    saveIds(pieceId ? [...ids, pieceId] : ids)
  }

  async function send(text) {
    const message = (text ?? draft).trim()
    if (!message || sending) return
    setSending(true)
    setError('')
    setDraft('')
    // Show the member's line straight away, before PACK answers
    setLook((l) => ({ ...l, tweak_chat: [...(l.tweak_chat || []), { role: 'member', text: message, outfit_index: index, pending: true }] }))
    try {
      const { data } = await api.post(`/api/v1/daily/${lookId}/refine`, {
        message, outfit_index: index, inspiration_image_urls: attachments,
      })
      setLook(data.data.look)
      setAttachments([])
    } catch (err) {
      setLook((l) => ({ ...l, tweak_chat: (l.tweak_chat || []).filter((m) => !m.pending) }))
      setDraft(message)
      setError(err.response?.data?.detail || "PACK couldn't change the look just now. Try again.")
    } finally {
      setSending(false)
    }
  }

  async function attach(e) {
    const picked = e.target.files?.[0]
    if (!picked) return
    setUploading(true)
    try {
      const file = await normalizeImage(picked)
      const fd = new FormData()
      fd.append('image', file)
      const { data } = await api.post('/api/v1/uploads/image', fd)
      setAttachments((a) => [...a, data.data.url].slice(0, MAX_INSPIRATION))
    } catch {
      setError("Couldn't attach that image. Try a JPG or PNG.")
    } finally {
      setUploading(false)
      if (fileRef.current) fileRef.current.value = ''
    }
  }

  async function wearIt() {
    setSaving(true)
    try {
      await api.post(`/api/v1/daily/${lookId}/choose`, { outfit_index: index })
      navigate('/plan')
    } catch {
      setError("Couldn't save today's look. Try again.")
      setSaving(false)
    }
  }

  if (status === 'loading' || status === 'empty' || status === 'error') {
    return (
      <div className={styles.page}>
        <BackLink to="/plan">Plan</BackLink>
        {status === 'loading' && <p className={styles.quiet}>Opening today&apos;s look...</p>}
        {status === 'empty' && (
          <div className={styles.emptyState}>
            <h1 className={styles.headline}>No look yet today.</h1>
            <p className={styles.quiet}>Plan styles one for you as soon as you open it.</p>
            <ForwardLink to="/plan">Go to Plan</ForwardLink>
          </div>
        )}
        {status === 'error' && <p className={styles.error} role="alert">{error}</p>}
      </div>
    )
  }

  const outfitCount = look.generated_outfits.length

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <div className={styles.headerText}>
          <BackLink to="/plan">Plan</BackLink>
          <h1 className={styles.headline}>Make it yours</h1>
          {outfitCount > 1 && <p className={styles.label}>Option {index + 1} of {outfitCount}</p>}
        </div>
        <button type="button" className={styles.btnPrimary} onClick={wearIt} disabled={saving || sending}>
          Wear this look
        </button>
      </header>

      <div className={styles.layout}>
        <section aria-label="Your look" className={styles.lookCol}>
          {/* Pinned while the swap rows scroll, so every change is visible. A moodboard:
              drag pieces to try placements; the arrangement saves with the outfit. */}
          <LookCollage items={pieces} compactOnPhone editable board={outfit?.board} onBoardChange={saveBoard} />
          <div className={styles.boardBar}>
            <p className={styles.boardHint}>Drag to move. Pinch, or tap a piece and drag its corner, to resize.</p>
            {outfit?.board && Object.keys(outfit.board).length > 0 && (
              <button type="button" className={styles.resetBtn} onClick={() => saveBoard({})}>Reset layout</button>
            )}
          </div>
          {outfit?.claude_note && <p className={styles.note}>{outfit.claude_note}</p>}
        </section>

        <section aria-label="Tweak" className={styles.tweakCol}>
          <div role="tablist" aria-label="How to tweak" className={styles.tabs}>
            <button type="button" role="tab" aria-selected={mode === 'swap'} className={mode === 'swap' ? styles.tabOn : styles.tab} onClick={() => setMode('swap')}>
              Swap pieces
            </button>
            <button type="button" role="tab" aria-selected={mode === 'chat'} className={mode === 'chat' ? styles.tabOn : styles.tab} onClick={() => setMode('chat')}>
              Tell PACK
            </button>
          </div>

          {error && <p className={styles.error} role="alert">{error}</p>}

          {mode === 'swap' ? (
            <div className={styles.swap}>
              <p className={styles.quiet}>
                Tap a piece to swap it in. PACK only suggests pieces that work with the rest of the look and today&apos;s weather.
              </p>
              {slots.map((slot) => {
                const current = pieces.find((p) => p.category === slot)
                const alts = (alternatives[slot] || []).filter((a) => a.id !== current?.id)
                return (
                  <div key={slot} className={styles.slot}>
                    <p className={styles.label}>{SLOT_LABELS[slot]}</p>
                    <div className={styles.options}>
                      {current ? (
                        <button type="button" className={`${styles.option} ${styles.optionOn}`} aria-pressed="true" title={current.name}>
                          {current.image_url ? <img src={current.image_url} alt={current.name} /> : <span>{current.name}</span>}
                        </button>
                      ) : (
                        <button type="button" className={`${styles.option} ${styles.optionOn} ${styles.optionNone}`} aria-pressed="true">
                          <span>None</span>
                        </button>
                      )}
                      {alts.map((alt) => (
                        <button
                          key={alt.id}
                          type="button"
                          className={styles.option}
                          aria-pressed="false"
                          onClick={() => swap(slot, alt.id)}
                          disabled={saving}
                          title={alt.name}
                          aria-label={`Swap in ${alt.name}`}
                        >
                          {alt.image_url ? <img src={alt.image_url} alt="" /> : <span>{alt.name}</span>}
                        </button>
                      ))}
                      {/* A layer can come off entirely */}
                      {slot === 'outerwear' && current && (
                        <button type="button" className={`${styles.option} ${styles.optionNone}`} onClick={() => swap(slot, null)} disabled={saving}>
                          <span>None</span>
                        </button>
                      )}
                      <button type="button" className={styles.allTile} onClick={() => setPicker(slot)} aria-label={`All ${SLOT_LABELS[slot].toLowerCase()} in your wardrobe`}>
                        All
                      </button>
                    </div>
                  </div>
                )
              })}
            </div>
          ) : (
            <div className={styles.chat}>
              <div className={styles.thread} ref={threadRef} aria-live="polite">
                <p className={styles.packMsg}>Want me to change anything about this look?</p>
                {thread.map((m, i) => (
                  <div key={i} className={m.role === 'member' ? styles.memberMsg : styles.packMsg}>
                    {m.image_urls?.length > 0 && (
                      <span className={styles.msgImages}>
                        {m.image_urls.map((url) => <img key={url} src={url} alt="Inspiration" />)}
                      </span>
                    )}
                    {m.text}
                  </div>
                ))}
                {sending && <p className={`${styles.packMsg} ${styles.typing}`}>Restyling...</p>}
              </div>

              <div className={styles.chips}>
                {QUICK_ASKS.map((ask) => (
                  <button key={ask} type="button" className={styles.chip} onClick={() => send(ask)} disabled={sending}>
                    {ask}
                  </button>
                ))}
              </div>

              {attachments.length > 0 && (
                <div className={styles.attachments}>
                  {attachments.map((url) => (
                    <span key={url} className={styles.attachment}>
                      <img src={url} alt="Inspiration to send" />
                      <button type="button" onClick={() => setAttachments((a) => a.filter((u) => u !== url))} aria-label="Remove image">
                        <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true">
                          <path d="M1 1l8 8M9 1l-8 8" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" />
                        </svg>
                      </button>
                    </span>
                  ))}
                </div>
              )}

              <form className={styles.composer} onSubmit={(e) => { e.preventDefault(); send() }}>
                <input ref={fileRef} type="file" accept={IMAGE_ACCEPT} hidden onChange={attach} />
                <button
                  type="button"
                  className={styles.attachBtn}
                  onClick={() => fileRef.current?.click()}
                  disabled={uploading || attachments.length >= MAX_INSPIRATION}
                  aria-label="Attach an inspiration image"
                >
                  <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.2" aria-hidden="true">
                    <rect x="1.5" y="2.5" width="13" height="11" />
                    <circle cx="5.5" cy="6" r="1.2" />
                    <path d="M1.5 11.5l4-3.5 3 2.5 2.5-2 3.5 3" strokeLinejoin="round" />
                  </svg>
                </button>
                <label htmlFor="tell-pack" className={styles.srOnly}>Tell PACK what to change</label>
                <input
                  id="tell-pack"
                  className={styles.input}
                  type="text"
                  placeholder={uploading ? 'Attaching...' : 'Tell PACK what to change...'}
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  disabled={sending}
                />
                <button type="submit" className={styles.btnPrimary} disabled={sending || !draft.trim()}>Send</button>
              </form>
            </div>
          )}
        </section>
      </div>

      {picker && (
        <WardrobePickerModal
          single
          title={`Choose ${SLOT_LABELS[picker].toLowerCase()}`}
          initialFilter={picker}
          onConfirm={([item]) => { setPicker(null); if (item) swap(picker, item.id || item._id) }}
          onClose={() => setPicker(null)}
        />
      )}
    </div>
  )
}
