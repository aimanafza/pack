import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import api from '../../utils/api.js'
import useStore from '../../store/index.js'
import ForwardLink from '../ui/ForwardLink.jsx'
import shop from '../../pages/ShopPage.module.css'
import styles from './Wishlist.module.css'

const MAX_PIECES = 4
const POLL_MS = 4000

// Pieces saved while deciding, and looks of several of them together on the avatar,
// with or without pieces the member already owns
export default function Wishlist({ wishlist, setWishlist, onRemove }) {
  const hasAvatar = useStore((s) => !!s.user?.avatar?.base_url)
  const wardrobe = useStore((s) => s.wardrobe)
  const setWardrobe = useStore((s) => s.setWardrobe)
  const [chosen, setChosen] = useState([])        // wishlist ids
  const [owned, setOwned] = useState([])          // wardrobe ids
  const [picking, setPicking] = useState(false)
  const [error, setError] = useState('')
  const [starting, setStarting] = useState(false)
  const { items, looks } = wishlist
  const total = chosen.length + owned.length

  // Forget choices for pieces removed from the wishlist
  useEffect(() => {
    setChosen((c) => c.filter((id) => items.some((i) => i.id === id)))
  }, [items])

  // Check back on looks still being dressed
  const dressing = looks.filter((l) => l.status === 'dressing').map((l) => l.id).join()
  useEffect(() => {
    if (!dressing) return
    const timer = setInterval(async () => {
      for (const id of dressing.split(',')) {
        try {
          const { data } = await api.get(`/api/v1/wishlist/looks/${id}`)
          setWishlist((w) => ({ ...w, looks: w.looks.map((l) => (l.id === id ? data.data : l)) }))
        } catch { /* try again next time */ }
      }
    }, POLL_MS)
    return () => clearInterval(timer)
  }, [dressing, setWishlist])

  function toggle(id) {
    setError('')
    setChosen((c) => {
      if (c.includes(id)) return c.filter((x) => x !== id)
      if (c.length + owned.length >= MAX_PIECES) {
        setError(`Choose up to ${MAX_PIECES} pieces for one look.`)
        return c
      }
      return [...c, id]
    })
  }

  async function openPicker() {
    setPicking(true)
    if (!wardrobe.length) {
      try {
        const { data } = await api.get('/api/v1/wardrobe/')
        setWardrobe(data.data)
      } catch { /* the picker says so */ }
    }
  }

  async function seeOnMe(wishlistIds = chosen, wardrobeIds = owned) {
    setStarting(true)
    setError('')
    try {
      const { data } = await api.post('/api/v1/wishlist/looks', { wishlist_ids: wishlistIds, wardrobe_ids: wardrobeIds })
      setWishlist((w) => ({ ...w, looks: [data.data, ...w.looks].slice(0, 6) }))
      setChosen([])
      setOwned([])
    } catch (err) {
      setError(err.response?.data?.detail || "That look didn't start. Try again in a moment.")
    }
    setStarting(false)
  }

  async function removeLook(id) {
    setWishlist((w) => ({ ...w, looks: w.looks.filter((l) => l.id !== id) }))
    try {
      await api.delete(`/api/v1/wishlist/looks/${id}`)
    } catch { /* gone from view either way */ }
  }

  const nameOf = (id) => items.find((i) => i.id === id)?.name
  const ownedName = (id) => wardrobe.find((w) => w.id === id)?.name
  const piecesOf = (look) => [...look.wishlist_ids.map(nameOf), ...look.wardrobe_ids.map(ownedName)].filter(Boolean)

  if (!items.length && !looks.length) {
    return (
      <p className={shop.noticeText}>
        Save pieces from your picks or checks to weigh them up here, then see them together on you.
      </p>
    )
  }

  return (
    <div className={styles.wishlist}>
      {items.length > 0 && (
        <>
          <p className={styles.hint}>
            Choose up to {MAX_PIECES} pieces, add any you own, and see them on you together.
          </p>
          <ul className={styles.grid}>
            {items.map((item) => {
              const on = chosen.includes(item.id)
              return (
                <li key={item.id} className={`${styles.card} ${on ? styles.cardOn : ''}`}>
                  <button
                    type="button"
                    className={styles.choose}
                    aria-pressed={on}
                    aria-label={`${on ? 'Unselect' : 'Select'} ${item.name}`}
                    onClick={() => toggle(item.id)}
                  >
                    <span className={styles.photo}>
                      {item.image_url && <img src={item.image_url} alt="" loading="lazy" />}
                      {on && <span className={styles.tick} aria-hidden="true">✓</span>}
                    </span>
                    <span className={shop.label}>{item.brand || (item.source === 'check' ? 'Checked' : 'Pick')}</span>
                    <span className={styles.name}>{item.name}</span>
                    {item.price && <span className={shop.meta}>{item.price}</span>}
                  </button>
                  <div className={styles.cardLinks}>
                    {item.url && (
                      <ForwardLink href={item.url} target="_blank" rel={item.source === 'pick' ? 'noopener noreferrer sponsored' : 'noopener noreferrer'}>
                        View
                      </ForwardLink>
                    )}
                    <button type="button" className={shop.quietBtn} onClick={() => onRemove(item)}>Remove</button>
                  </div>
                </li>
              )
            })}
          </ul>

          {owned.length > 0 && (
            <p className={styles.ownedLine}>
              With pieces you own: {owned.map(ownedName).filter(Boolean).join(', ')}
            </p>
          )}

          <div className={styles.actions}>
            <button
              type="button"
              className={shop.btnPrimary}
              onClick={() => seeOnMe()}
              disabled={!chosen.length || starting || !hasAvatar}
            >
              {starting ? 'Starting...' : chosen.length ? `See ${total === 1 ? 'it' : `these ${total}`} on me` : 'See them on me'}
            </button>
            <button type="button" className={shop.btnOutline} onClick={openPicker} disabled={total >= MAX_PIECES && !owned.length}>
              {owned.length ? `Pieces you own · ${owned.length}` : 'Add pieces you own'}
            </button>
          </div>
          {!hasAvatar && (
            <div className={styles.inlineNote}>
              <p className={shop.noticeText}>Create your avatar first, and your wishlist can show on you.</p>
              <ForwardLink to="/profile/build-avatar">Create your avatar</ForwardLink>
            </div>
          )}
          {error && <p className={styles.error} role="alert">{error}</p>}
        </>
      )}

      {looks.length > 0 && (
        <div className={styles.looksBlock}>
          <p className={shop.label}>On you</p>
          <ul className={styles.looks}>
            {looks.map((look) => (
              <li key={look.id} className={styles.look}>
                <span className={styles.lookPhoto}>
                  {look.status === 'ready' && <img src={look.image_url} alt={`You wearing ${piecesOf(look).join(', ') || 'your wishlist pieces'}`} />}
                  {look.status === 'dressing' && <span className={shop.waiting}>Dressing your avatar...</span>}
                  {look.status === 'failed' && <span className={styles.lookError}>{look.error}</span>}
                </span>
                <span className={shop.meta}>{piecesOf(look).join(' · ')}</span>
                <div className={styles.cardLinks}>
                  {look.status === 'failed' && (
                    <button
                      type="button"
                      className={shop.quietBtn}
                      onClick={() => { removeLook(look.id); seeOnMe(look.wishlist_ids.filter(nameOf), look.wardrobe_ids) }}
                      disabled={starting || !look.wishlist_ids.some(nameOf)}
                    >
                      Try again
                    </button>
                  )}
                  {look.status !== 'dressing' && (
                    <button type="button" className={shop.quietBtn} onClick={() => removeLook(look.id)}>Remove</button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}

      {picking && (
        <OwnedPicker
          wardrobe={wardrobe}
          chosen={owned}
          room={MAX_PIECES - chosen.length}
          onDone={(ids) => { setOwned(ids); setPicking(false) }}
          onClose={() => setPicking(false)}
        />
      )}
    </div>
  )
}

// Choose pieces they already own to wear with the wishlist pieces
function OwnedPicker({ wardrobe, chosen, room, onDone, onClose }) {
  const [ids, setIds] = useState(chosen)
  const cardRef = useRef(null)
  const limit = Math.max(0, Math.min(MAX_PIECES - 1, room))

  useEffect(() => {
    const previous = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const onKey = (e) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    cardRef.current?.focus()
    return () => {
      window.removeEventListener('keydown', onKey)
      document.body.style.overflow = previous
    }
  }, [onClose])

  function toggle(id) {
    setIds((c) => (c.includes(id) ? c.filter((x) => x !== id) : c.length < limit ? [...c, id] : c))
  }

  return createPortal(
    <div className={styles.overlay} onClick={onClose}>
      <div
        className={styles.sheet}
        role="dialog"
        aria-modal="true"
        aria-labelledby="owned-picker-title"
        tabIndex={-1}
        ref={cardRef}
        onClick={(e) => e.stopPropagation()}
      >
        <div className={styles.sheetTop}>
          <h2 id="owned-picker-title" className={styles.sheetTitle}>Wear them with</h2>
          <button type="button" className={shop.quietBtn} onClick={onClose}>Close</button>
        </div>
        <p className={shop.meta}>
          {limit ? `Choose up to ${limit} ${limit === 1 ? 'piece' : 'pieces'} you own. ${ids.length} chosen.` : 'This look is full. Unselect a wishlist piece to add one you own.'}
        </p>
        {!wardrobe.length ? (
          <p className={shop.noticeText}>Your wardrobe is empty, or it didn&apos;t load. Close this and try again.</p>
        ) : (
          <ul className={styles.ownedGrid}>
            {wardrobe.map((w) => {
              const on = ids.includes(w.id)
              return (
                <li key={w.id}>
                  <button
                    type="button"
                    className={`${styles.owned} ${on ? styles.cardOn : ''}`}
                    aria-pressed={on}
                    onClick={() => toggle(w.id)}
                    disabled={!on && ids.length >= limit}
                  >
                    <span className={styles.ownedPhoto}>
                      {w.image_url && <img src={w.image_url} alt="" loading="lazy" />}
                      {on && <span className={styles.tick} aria-hidden="true">✓</span>}
                    </span>
                    <span className={styles.ownedName}>{w.name}</span>
                  </button>
                </li>
              )
            })}
          </ul>
        )}
        <div className={styles.sheetActions}>
          <button type="button" className={shop.btnPrimary} onClick={() => onDone(ids)}>
            {ids.length ? `Use ${ids.length} ${ids.length === 1 ? 'piece' : 'pieces'}` : 'Done'}
          </button>
        </div>
      </div>
    </div>,
    document.body
  )
}
