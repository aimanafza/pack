import { useEffect, useRef, useState } from 'react'
import api from '../utils/api.js'
import ForwardLink from '../components/ui/ForwardLink.jsx'
import styles from './ShopPage.module.css'

const SECTIONS = [
  { id: 'gaps', label: "What's missing" },
  { id: 'nearby', label: 'Secondhand nearby' },
  { id: 'online', label: 'Online picks' },
  { id: 'checks', label: 'Your checks' },
]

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

// The overall score as a word the shopper can act on
function verdictLabel(analysis) {
  const score = analysis.scores?.overall
  if (score == null) return 'Checked'
  if (score >= 7.5) return 'Worth it'
  if (score >= 5) return 'Sleep on it'
  return 'Skip it'
}

function firstSentence(text = '') {
  const clean = text.replace(/\s+/g, ' ').trim()
  const end = clean.search(/[.!?](\s|$)/)
  return end > 0 ? clean.slice(0, end + 1) : clean
}

function storeName(url = '') {
  try {
    const host = new URL(url).hostname.replace(/^www\./, '')
    const name = host.split('.')[0]
    return name.charAt(0).toUpperCase() + name.slice(1)
  } catch {
    return ''
  }
}

function shortDate(iso) {
  if (!iso) return ''
  return new Date(iso.endsWith('Z') ? iso : `${iso}Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
}

// Shop: what the wardrobe is missing first, then where to find it secondhand, then new
// picks, then every purchase check. Buy less, buy what works.
export default function ShopPage() {
  const [active, setActive] = useState('gaps')
  const sectionRefs = useRef({})
  const picked = useRef({ id: null, until: 0 })   // a tapped pill wins while the page scrolls to it

  const [gaps, setGaps] = useState({ status: 'loading', items: [], error: '' })
  const [nearby, setNearby] = useState({ status: 'loading', enabled: true, stores: [], city: '', error: '' })
  const [gapFilter, setGapFilter] = useState('')
  const [cityInput, setCityInput] = useState('')
  const [editingCity, setEditingCity] = useState(false)
  const [chosenCity, setChosenCity] = useState('')   // a city typed in, used over location
  const location = useRef(undefined)
  const [picks, setPicks] = useState({ status: 'loading', items: [], sample: false })
  const [pickGap, setPickGap] = useState('')   // show only the picks for one gap
  const [checks, setChecks] = useState({ status: 'loading', items: [] })

  const gapsRefreshed = useRef(false)  // "Read it again" also rebuilds the picks

  async function loadGaps(refresh = false) {
    gapsRefreshed.current = refresh
    setGaps((g) => ({ ...g, status: 'loading', error: '' }))
    try {
      const { data } = await api.get(`/api/v1/shop/gaps${refresh ? '?refresh=true' : ''}`)
      const items = data.data.gaps || []
      setGaps({ status: data.data.reason === 'small_wardrobe' ? 'small' : items.length ? 'ready' : 'empty', items, error: '' })
    } catch (err) {
      setGaps({ status: 'error', items: [], error: err.response?.data?.detail || "Couldn't read your wardrobe just now." })
    }
  }

  // Picks are built from the gaps, so they load once the gaps are in
  async function loadPicks(refresh = false) {
    setPicks((p) => ({ ...p, status: 'loading' }))
    try {
      const { data } = await api.get(`/api/v1/shop/picks${refresh ? '?refresh=true' : ''}`)
      const d = data.data
      setPicks({
        status: !d.enabled ? 'off' : d.reason === 'needs_gaps' ? 'needs_gaps' : 'ready',
        items: d.picks || [], sample: !!d.sample,
      })
    } catch {
      setPicks({ status: 'error', items: [], sample: false })
    }
  }

  async function loadNearby({ city = '', gap = gapFilter } = {}) {
    setNearby((n) => ({ ...n, status: 'loading', error: '' }))
    try {
      const params = new URLSearchParams()
      if (city) {
        params.set('city', city)
      } else {
        if (location.current === undefined) location.current = await getLocation()
        if (!location.current) {
          // Without a location, only ask for a city if store search is switched on
          try {
            const { data } = await api.get('/api/v1/shop/nearby')
            if (!data.data.enabled) {
              setNearby((n) => ({ ...n, status: 'off', enabled: false }))
              return
            }
          } catch { /* switched on: it wants a place */ }
          setNearby((n) => ({ ...n, status: 'needs_city' }))
          return
        }
        params.set('lat', location.current.lat)
        params.set('lon', location.current.lon)
      }
      if (gap) params.set('gap', gap)
      const { data } = await api.get(`/api/v1/shop/nearby?${params}`)
      const d = data.data
      setNearby({
        status: !d.enabled ? 'off' : d.stores.length ? 'ready' : 'empty',
        enabled: d.enabled, stores: d.stores || [], city: d.city || city, error: '',
      })
    } catch (err) {
      setNearby((n) => ({ ...n, status: 'error', error: err.response?.data?.detail || "Couldn't find stores just now." }))
    }
  }

  useEffect(() => {
    if (gaps.status === 'ready') loadPicks(gapsRefreshed.current)
    else if (gaps.status !== 'loading') setPicks((p) => ({ ...p, status: 'needs_gaps' }))
    gapsRefreshed.current = false
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gaps.status, gaps.items])

  useEffect(() => {
    loadGaps()
    loadNearby()
    api.get('/api/v1/purchase-analysis/me')
      .then(({ data }) => setChecks({ status: 'ready', items: data.data || [] }))
      .catch(() => setChecks({ status: 'error', items: [] }))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // The pill for the section being read is filled: the last section whose top has
  // passed a third of the way down the screen, or the last one at the page bottom
  useEffect(() => {
    function update() {
      if (Date.now() < picked.current.until) return setActive(picked.current.id)
      const ids = SECTIONS.map((s) => s.id).filter((id) => sectionRefs.current[id])
      if (!ids.length) return
      const atBottom = window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 4
      if (atBottom) return setActive(ids[ids.length - 1])
      const line = window.innerHeight / 3
      const passed = ids.filter((id) => sectionRefs.current[id].getBoundingClientRect().top <= line)
      setActive(passed.length ? passed[passed.length - 1] : ids[0])
    }
    window.addEventListener('scroll', update, { passive: true })
    update()
    return () => window.removeEventListener('scroll', update)
    // Sections change height as they load, so check again each time one does
  }, [nearby.status, gaps.status, picks.status, checks.status])

  function goTo(id) {
    picked.current = { id, until: Date.now() + 1200 }
    setActive(id)
    sectionRefs.current[id]?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  function findSecondhand(gap) {
    setGapFilter(gap.name)
    loadNearby({ city: chosenCity, gap: gap.name })
    goTo('nearby')
  }

  async function markBought(id, bought) {
    try {
      await api.patch(`/api/v1/purchase-analysis/${id}/bought`, { bought, passed_note: '' })
      setChecks((c) => ({ ...c, items: c.items.map((a) => ((a.id || a._id) === id ? { ...a, bought } : a)) }))
    } catch { /* the row stays as it was */ }
  }

  const nearbyOn = nearby.status !== 'off'
  const sections = SECTIONS.filter((s) => s.id !== 'nearby' || nearbyOn)
  const setRef = (id) => (el) => { sectionRefs.current[id] = el }

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <p className={styles.label}>Shop</p>
        <h1 className={styles.headline}>Buy less. Buy what works.</h1>
        <p className={styles.sub}>
          Every pick here is checked against the clothes you already own. Secondhand first, new when it earns its place.
        </p>
        <nav aria-label="Shop sections" className={styles.pills}>
          {sections.map((s) => (
            <button
              key={s.id}
              type="button"
              className={active === s.id ? styles.pillOn : styles.pill}
              onClick={() => goTo(s.id)}
              aria-current={active === s.id ? 'true' : undefined}
            >
              {s.label}
            </button>
          ))}
        </nav>
      </header>

      {/* 1. What the wardrobe is missing */}
      <section id="gaps" ref={setRef('gaps')} aria-label="What your wardrobe is missing" className={styles.section}>
        <div className={styles.sectionTop}>
          <p className={styles.label}>What your wardrobe is missing</p>
          {gaps.status === 'ready' && (
            <button type="button" className={styles.quietBtn} onClick={() => loadGaps(true)}>Read it again</button>
          )}
        </div>
        {gaps.status === 'loading' && <p className={styles.waiting}>Reading your wardrobe...</p>}
        {gaps.status === 'error' && (
          <div className={styles.notice}>
            <p className={styles.noticeText}>{gaps.error}</p>
            <button type="button" className={styles.btnOutline} onClick={() => loadGaps()}>Try again</button>
          </div>
        )}
        {gaps.status === 'small' && (
          <div className={styles.notice}>
            <p className={styles.noticeText}>Add a few more pieces and PACK will show you what your wardrobe is missing.</p>
            <ForwardLink to="/wardrobe">Add pieces</ForwardLink>
          </div>
        )}
        {gaps.status === 'empty' && (
          <p className={styles.noticeText}>Your wardrobe covers the basics well. Nothing is missing right now.</p>
        )}
        {gaps.status === 'ready' && (
          <div className={styles.gapGrid}>
            {gaps.items.map((g) => (
              <article key={g.rank} className={styles.gapCard}>
                <p className={styles.rank}>{String(g.rank).padStart(2, '0')}</p>
                <h2 className={styles.gapName}>{g.name}</h2>
                <p className={styles.gapReason}>{g.reason}</p>
                {g.works_with_count > 0 && (
                  <p className={styles.meta}>Works with {g.works_with_count} {g.works_with_count === 1 ? 'piece' : 'pieces'} you own</p>
                )}
                <div className={styles.gapLinks}>
                  {nearbyOn && <ForwardLink onClick={() => findSecondhand(g)}>Find it secondhand</ForwardLink>}
                  <ForwardLink onClick={() => { setPickGap(g.name); goTo('online') }} className={styles.muted}>Shop online</ForwardLink>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>

      {/* 2. Secondhand near you (hidden until stores can be looked up) */}
      {nearbyOn && (
        <section id="nearby" ref={setRef('nearby')} aria-label="Secondhand near you" className={styles.section}>
          <div className={styles.sectionTop}>
            <p className={styles.label}>Secondhand near you{gapFilter ? ` · for ${gapFilter.toLowerCase()}` : ''}</p>
            {nearby.city && !editingCity && (
              <ForwardLink onClick={() => { setEditingCity(true); setCityInput(nearby.city) }}>
                {nearby.city} · Change
              </ForwardLink>
            )}
          </div>

          {(editingCity || nearby.status === 'needs_city') && (
            <form
              className={styles.cityForm}
              onSubmit={(e) => {
                e.preventDefault()
                if (!cityInput.trim()) return
                setEditingCity(false)
                setChosenCity(cityInput.trim())
                loadNearby({ city: cityInput.trim() })
              }}
            >
              <label htmlFor="shop-city" className={styles.srOnly}>City</label>
              <input
                id="shop-city"
                className={styles.input}
                placeholder="Which city?"
                value={cityInput}
                onChange={(e) => setCityInput(e.target.value)}
              />
              <button type="submit" className={styles.btnPrimary}>Find stores</button>
            </form>
          )}
          {nearby.status === 'needs_city' && !editingCity && (
            <p className={styles.noticeText}>Share your location, or name a city above, to see stores near you.</p>
          )}
          {nearby.status === 'loading' && <p className={styles.waiting}>Finding stores near you...</p>}
          {nearby.status === 'error' && (
            <div className={styles.notice}>
              <p className={styles.noticeText}>{nearby.error}</p>
              <button type="button" className={styles.btnOutline} onClick={() => loadNearby({ city: chosenCity })}>Try again</button>
            </div>
          )}
          {nearby.status === 'empty' && (
            <p className={styles.noticeText}>No secondhand stores came up here. Try a nearby city.</p>
          )}
          {nearby.status === 'ready' && (
            <div className={styles.storeGrid}>
              {nearby.stores.slice(0, 3).map((s) => (
                <a key={s.id} href={s.maps_url} target="_blank" rel="noreferrer" className={styles.store}>
                  <span className={styles.storePhoto}>
                    {s.photo_url && <img src={s.photo_url} alt="" loading="lazy" />}
                  </span>
                  <span className={styles.storeName}>{s.name}</span>
                  <span className={styles.meta}>
                    {[s.area, s.distance_km != null ? `${s.distance_km} km` : ''].filter(Boolean).join(' · ')}
                  </span>
                  {gapFilter && <span className={styles.storeFit}>Try here for: {gapFilter.toLowerCase()}</span>}
                </a>
              ))}
            </div>
          )}
        </section>
      )}

      {/* 3. Online picks */}
      <section id="online" ref={setRef('online')} aria-label="Online picks" className={styles.section}>
        <div className={styles.sectionTop}>
          <p className={styles.label}>Online picks for you{pickGap ? ` · ${pickGap.toLowerCase()}` : ''}</p>
          {pickGap && <button type="button" className={styles.quietBtn} onClick={() => setPickGap('')}>Show all picks</button>}
        </div>
        {picks.sample && picks.items.length > 0 && (
          <p className={styles.sampleNote}>Sample products for testing. These brands, prices and links aren&apos;t real.</p>
        )}
        {picks.status === 'loading' && <p className={styles.waiting}>Finding pieces for your gaps...</p>}
        {picks.status === 'off' && (
          <p className={styles.noticeText}>Picks are on the way. Your gaps above are the best place to start.</p>
        )}
        {picks.status === 'needs_gaps' && (
          <p className={styles.noticeText}>Picks follow your gaps. Once PACK has read your wardrobe, they show up here.</p>
        )}
        {picks.status === 'error' && (
          <div className={styles.notice}>
            <p className={styles.noticeText}>Couldn&apos;t find picks just now.</p>
            <button type="button" className={styles.btnOutline} onClick={() => loadPicks()}>Try again</button>
          </div>
        )}
        {picks.status === 'ready' && picks.items.length === 0 && (
          <p className={styles.noticeText}>Nothing in the catalog fits your gaps well yet. Secondhand is the place to look.</p>
        )}
        {picks.status === 'ready' && picks.items.length > 0 && (
          <>
            <ol className={styles.picks}>
              {picks.items.filter((p) => !pickGap || p.gap === pickGap).map((p, i) => (
                <li key={p.id} className={styles.pick}>
                  <span className={styles.pickRank}>{i + 1}</span>
                  <span className={styles.pickThumb}>{p.image_url && <img src={p.image_url} alt="" loading="lazy" />}</span>
                  <span className={styles.pickText}>
                    <span className={styles.label}>
                      {[p.brand, p.independent ? `Independent${p.country ? `, ${p.country}` : ''}` : ''].filter(Boolean).join(' · ')}
                    </span>
                    <span className={styles.pickName}>{p.name}</span>
                    <span className={styles.meta}>
                      {[p.price, p.unlocks ? `Goes with ${p.unlocks} of your pieces` : ''].filter(Boolean).join(' · ')}
                    </span>
                    {p.reason && <span className={styles.pickReason}>{p.reason}</span>}
                  </span>
                  {/* PACK's own link: the shop link is only made when this is tapped */}
                  <ForwardLink href={p.url} target="_blank" rel="noopener noreferrer sponsored">View</ForwardLink>
                </li>
              ))}
            </ol>
            <p className={styles.disclosure}>
              PACK may earn a commission if you buy through these links. It doesn&apos;t change what PACK picks or the order.
            </p>
          </>
        )}
      </section>

      {/* 4. Purchase checks from the extension */}
      <section id="checks" ref={setRef('checks')} aria-label="Your purchase checks" className={styles.section}>
        <div className={styles.sectionTop}>
          <p className={styles.label}>Your purchase checks</p>
          <ForwardLink to="/auth/extension-login">Get the Chrome extension</ForwardLink>
        </div>
        {checks.status === 'loading' && <p className={styles.waiting}>Opening your checks...</p>}
        {checks.status === 'error' && <p className={styles.noticeText}>Couldn&apos;t load your checks. Refresh to try again.</p>}
        {checks.status === 'ready' && checks.items.length === 0 && (
          <p className={styles.noticeText}>
            Nothing checked yet. On any product page, open the PACK extension to see how a piece works with your wardrobe before you buy.
          </p>
        )}
        {checks.items.length > 0 && (
          <div className={styles.checks}>
            {checks.items.map((a) => {
              const id = a.id || a._id
              return (
                <div key={id} className={styles.check}>
                  <span className={styles.checkThumb}>
                    {a.product_image_url && <img src={a.product_image_url} alt="" loading="lazy" />}
                  </span>
                  <div className={styles.checkItem}>
                    <p className={styles.checkName}>{a.product_name || 'Product'}</p>
                    <p className={styles.meta}>
                      {[a.brand || storeName(a.product_url), shortDate(a.created_at)].filter(Boolean).join(' · ')}
                    </p>
                  </div>
                  <p className={styles.verdict}>{verdictLabel(a)}</p>
                  <div className={styles.checkReason}>
                    <p className={`${styles.meta} ${styles.reason}`}>{firstSentence(a.verdict)}</p>
                    {a.bought == null ? (
                      <p className={styles.boughtRow}>
                        Bought it?
                        <button type="button" className={styles.textBtn} onClick={() => markBought(id, true)}>Yes</button>
                        <button type="button" className={styles.textBtn} onClick={() => markBought(id, false)}>No</button>
                      </p>
                    ) : (
                      <p className={styles.boughtTag}>{a.bought ? 'Bought' : 'Passed'}</p>
                    )}
                  </div>
                  <ForwardLink to={`/shop/checks/${id}`} className={styles.checkLink}>Details</ForwardLink>
                </div>
              )
            })}
          </div>
        )}
      </section>
    </div>
  )
}
