import { useEffect, useRef, useState } from 'react'
import { glide, prefersReducedMotion } from './film.js'
import styles from './ExtensionDemo.module.css'
import useHoldUntilPlayed from './useHoldUntilPlayed.js'
import HoldNote from './HoldNote.jsx'

// A copy of the PACK Chrome extension on a real product, built in HTML so it stays
// sharp at any size. It's a film, not a control: nothing in it can be clicked. While
// it's on screen it plays on repeat: the extension switches on, its button is
// clicked, PACK checks the dress against a real wardrobe, dresses the shopper's
// avatar, scrolls to the end, then starts over. The copy and scores come from a real
// check (analysis 6b0eab051c9e37fac3e74eee), and the panel markup mirrors
// pack-extension/sidepanel.js so the two read the same.

const IMG = '/landing/qingni'

const PRODUCT = {
  brand: 'Daphale Studios',
  name: 'Qingni Dress',
  price: 'USD 139',
  image: `${IMG}/dress_front.webp`,
  url: 'daphalestudios.com/product/qingni-dress',
}

const LOADING_MESSAGES = [
  'Reading your wardrobe…',
  'Researching the brand…',
  'Counting outfit combinations…',
  'Writing your verdict…',
]

const STYLE_EXPANSION_NOTE =
  'This is a genuine style expansion into East-Asian romanticism that sits adjacent to but not quite within your Parisian and 90s CK references, so it is a considered departure rather than a random one, though it demands honesty about whether you will actually reach for it.'

// Same order and labels as the extension's score bars
const SCORES = [
  { key: 'versatility', label: 'Versatility', value: 4 },
  { key: 'style_alignment', label: 'Style fit', value: 7 },
  { key: 'gap_fill', label: 'Gap fill', value: 6 },
  { key: 'quality', label: 'Brand quality', value: 6 },
  { key: 'cost_per_outfit', label: 'Cost/outfit', value: 6 },
  { key: 'overall', label: 'Overall', value: 6 },
]

const VERDICT =
  'This dress is genuinely beautiful and not a thoughtless buy. The silhouette suits your fitted preference, the black jacquard is rich without being loud, and it fills a partial gap in your evening wardrobe. The concern is not whether it looks good on a hanger, it is whether Daphale Studios at $139 is a brand you can trust, and whether a piece this occasion-specific will get worn more than twice a year. How often in the next 12 months do you realistically have an event where this, and not your navy silk dress, is the right call?'

const ARCHETYPE_NOTE =
  'You are building a wide-ranging wardrobe rather than a tight edit, and this qipao-inspired piece confirms you are drawn to aesthetic novelty over strict cohesion.'

// Each look can show more than one angle; they're stacked in the order given
const LOOKS = [
  {
    images: [`${IMG}/look_polka.webp`],
    pieces: [`${IMG}/dress_front.webp`, `${IMG}/flats.webp`],
    name: 'Polka Dot Afternoon',
    occasion: 'gallery day',
    note: 'Sheer polka-dot tights and your black ballet flats make the brocade playful, so it works in daylight, not only after dark.',
  },
  {
    images: [`${IMG}/look_blue_front.webp`, `${IMG}/look_blue.webp`],
    pieces: [`${IMG}/dress_back.webp`, `${IMG}/heels.webp`],
    name: 'The Open Back',
    occasion: 'dinner',
    note: 'The pearl buttons and keyhole back are the reason to buy this. Pale blue socks and your black slingbacks keep it from reading formal.',
  },
]



export default function ExtensionDemo() {
  const rootRef = useRef(null)
  // The pointer lives inside the page area (under the address bar), so it's placed relative to that
  const viewportRef = useRef(null)
  const bodyRef = useRef(null)
  const floatRef = useRef(null)
  const runId = useRef(0)

  const [extensionOn, setExtensionOn] = useState(false)
  const [floatShown, setFloatShown] = useState(false)
  const [panelOpen, setPanelOpen] = useState(false)
  const [view, setView] = useState('analysing') // analysing | results | looks
  const [message, setMessage] = useState(0)
  const [barsFilled, setBarsFilled] = useState(false)
  const [answered, setAnswered] = useState(false)
  const [dressed, setDressed] = useState([])
  const [cursor, setCursor] = useState({ x: 0, y: 0, shown: false, pressed: false })
  // Phones: hold the page here until the film has played through once
  const [played, setPlayed] = useState(false)
  const holding = useHoldUntilPlayed(rootRef, played)

  useEffect(() => {
    const wait = (ms) => new Promise((r) => setTimeout(r, ms))

    // Reduced motion: the finished check, held still
    if (prefersReducedMotion()) {
      setExtensionOn(true)
      setFloatShown(true)
      setPanelOpen(true)
      setView('results')
      setBarsFilled(true)
      setPlayed(true)
      return undefined
    }

    // One pass of the film. Returns early the moment it's cancelled.
    async function playOnce(alive) {
      const pointAt = async (el, ms = 1000) => {
        const area = viewportRef.current
        if (!el || !area || !alive()) return
        const w = area.getBoundingClientRect()
        const r = el.getBoundingClientRect()
        setCursor({ x: r.left - w.left + r.width * 0.5, y: r.top - w.top + r.height * 0.5, shown: true, pressed: false })
        await wait(ms)
      }
      const press = async () => {
        setCursor((c) => ({ ...c, pressed: true }))
        await wait(180)
        setCursor((c) => ({ ...c, pressed: false }))
        await wait(120)
      }

      setExtensionOn(false)
      setFloatShown(false)
      setPanelOpen(false)
      setView('analysing')
      setMessage(0)
      setBarsFilled(false)
      setAnswered(false)
      setDressed([])
      const area = viewportRef.current
      if (area) setCursor({ x: area.clientWidth * 0.3, y: area.clientHeight * 0.8, shown: false, pressed: false })

      await wait(600); if (!alive()) return
      setExtensionOn(true)
      await wait(600); if (!alive()) return
      setFloatShown(true)
      await wait(500); if (!alive()) return
      setCursor((c) => ({ ...c, shown: true }))
      await wait(200)
      await pointAt(floatRef.current); if (!alive()) return
      await press(); if (!alive()) return
      setPanelOpen(true)

      for (let i = 0; i < LOADING_MESSAGES.length; i++) {
        setMessage(i)
        await wait(950); if (!alive()) return
      }

      setView('results')
      if (bodyRef.current) bodyRef.current.scrollTop = 0
      await wait(60)
      setBarsFilled(true)
      await wait(1300); if (!alive()) return

      const body = bodyRef.current
      await pointAt(body?.querySelector('[data-demo="exploring"]')); if (!alive()) return
      await press(); if (!alive()) return
      setAnswered(true)
      await wait(900); if (!alive()) return
      setCursor((c) => ({ ...c, shown: false }))

      const verdict = body?.querySelector('[data-demo="verdict"]')
      if (verdict) await glide(body, verdict.offsetTop - 120, 2600, alive)
      await wait(2600); if (!alive()) return
      await glide(body, body.scrollHeight, 1400, alive)
      await wait(300); if (!alive()) return

      await pointAt(body?.querySelector('[data-demo="to-looks"]')); if (!alive()) return
      await press(); if (!alive()) return
      setView('looks')
      if (bodyRef.current) bodyRef.current.scrollTop = 0
      setCursor((c) => ({ ...c, shown: false }))

      for (let i = 0; i < LOOKS.length; i++) {
        await wait(i === 0 ? 1500 : 900); if (!alive()) return
        setDressed((d) => { const n = [...d]; n[i] = true; return n })
      }
      await wait(1600); if (!alive()) return

      // Read down through every look, all the way to the end of the panel
      const looksBody = bodyRef.current
      for (let i = 1; i < LOOKS.length; i++) {
        const block = looksBody?.querySelector(`[data-demo="look-${i}"]`)
        if (block) await glide(looksBody, block.offsetTop - 70, 2400, alive)
        await wait(1400); if (!alive()) return
      }
      if (looksBody) {
        // Speed tracks distance, so the long scroll past a tall look isn't a blur
        const distance = looksBody.scrollHeight - looksBody.clientHeight - looksBody.scrollTop
        await glide(looksBody, looksBody.scrollHeight, Math.max(1600, distance * 3.2), alive)
      }
      await wait(2200); if (!alive()) return

      // Close the panel before the next pass starts over
      setPanelOpen(false)
      await wait(900)
    }

    async function loop(alive) {
      while (alive()) {
        await playOnce(alive)
        if (alive()) setPlayed(true)
      }
    }

    // Play only while the demo is on screen; leaving stops it, and coming back
    // starts again from the beginning
    const el = rootRef.current
    if (!el || typeof IntersectionObserver === 'undefined') {
      const id = ++runId.current
      loop(() => runId.current === id)
      return () => { runId.current += 1 }
    }
    let onScreen = false
    const io = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting && !onScreen) {
        onScreen = true
        const id = ++runId.current
        loop(() => runId.current === id)
      } else if (!entry.isIntersecting && onScreen) {
        onScreen = false
        runId.current += 1
      }
    }, { threshold: 0.35 })
    io.observe(el)
    return () => {
      io.disconnect()
      runId.current += 1
    }
  }, [])

  return (
    <figure
      className={styles.demo}
      ref={rootRef}
      role="img"
      aria-label="The PACK extension at work on a product page: it checks a black jacquard dress against the shopper's wardrobe, scores it, gives a verdict, and shows the dress styled on the shopper's own avatar."
    >
      <div className={`${styles.window} ${panelOpen ? styles.open : ''}`} aria-hidden="true">
        {/* Browser bar: the PACK icon switches on when the film starts */}
        <div className={styles.browserBar}>
          <span className={styles.lights}><i /><i /><i /></span>
          <span className={styles.address}>
            <svg width="10" height="10" viewBox="0 0 10 10">
              <rect x="2" y="4.5" width="6" height="4.5" fill="none" stroke="currentColor" strokeWidth="0.9" />
              <path d="M3.4 4.5V3.2a1.6 1.6 0 013.2 0v1.3" fill="none" stroke="currentColor" strokeWidth="0.9" />
            </svg>
            {PRODUCT.url}
          </span>
          <span className={`${styles.toolbarIcon} ${extensionOn ? styles.toolbarOn : ''} ${panelOpen ? styles.toolbarActive : ''}`}>
            <img src="/landing/pack-mark-ink.png" alt="" />
          </span>
        </div>

        <div className={styles.viewport} ref={viewportRef}>
          {/* The shop's product page */}
          <div className={styles.page}>
            <div className={styles.shopNav}>
              <span className={styles.shopNavLinks}>Shop<span>New in</span></span>
              <span className={styles.shopLogo}>Daphale Studios</span>
              <span className={styles.shopBag}>Bag (0)</span>
            </div>
            <div className={styles.product}>
              <div className={styles.gallery}>
                <div className={styles.thumbs}>
                  <img src={`${IMG}/dress_front.webp`} alt="" className={styles.thumbOn} />
                  <img src={`${IMG}/dress_back.webp`} alt="" />
                </div>
                <div className={styles.mainWrap}>
                  <img src={`${IMG}/dress_front.webp`} alt="" className={styles.galleryMain} />
                </div>
              </div>
              <div className={styles.info}>
                <p className={styles.infoName}>Qingni Dress</p>
                <p className={styles.infoPrice}>$139.00</p>
                <p className={styles.infoFabric}>Black brocade, cotton lining. Mandarin collar, puffed sleeves, open back with pearl buttons.</p>
                <div className={styles.sizes}>
                  {['XS', 'S', 'M', 'L'].map((s) => <span key={s} className={s === 'S' ? styles.sizeOn : ''}>{s}</span>)}
                </div>
                <span className={styles.addToBag}>Add to bag</span>
              </div>
            </div>

            {/* The floating PACK button the extension adds to product pages */}
            <span ref={floatRef} className={`${styles.floatBtn} ${floatShown ? styles.floatShown : ''}`}>
              <img src="/landing/pack-mark-ink.png" alt="" className={styles.floatMark} />
            </span>
          </div>

          {/* Chrome's side panel with PACK inside it */}
          <div className={styles.sidePanel}>
            <div className={styles.chromeHead}>
              <img src="/landing/pack-mark-ink.png" alt="" className={styles.chromeIcon} />
              <span className={styles.chromeTitle}>PACK: Shop with your wardrobe</span>
              <span className={styles.chromeClose}>
                <svg width="10" height="10" viewBox="0 0 10 10"><path d="M1.5 1.5l7 7M8.5 1.5l-7 7" stroke="currentColor" strokeWidth="1.1" /></svg>
              </span>
            </div>

            <div className={styles.panelBody} ref={bodyRef}>
              <div className={styles.panelHeader}>
                <span className={styles.panelLogo}>pack</span>
                <span className={styles.headerTag}>{view === 'analysing' ? 'Analysing' : view === 'looks' ? 'Looks' : 'Analysis'}</span>
              </div>

              {view === 'analysing' && (
                <div className={styles.loadingWrap}>
                  <div className={styles.spinner} />
                  <p key={message} className={styles.loadingLabel}>{LOADING_MESSAGES[message]}</p>
                </div>
              )}

              {view !== 'analysing' && (
                <div className={styles.productCard}>
                  <div className={styles.productImg}><img src={PRODUCT.image} alt="" /></div>
                  <div>
                    <p className={styles.productBrand}>{PRODUCT.brand}</p>
                    <p className={styles.productName}>{PRODUCT.name}</p>
                    <span className={styles.productPrice}>{PRODUCT.price}</span>
                  </div>
                </div>
              )}

              {view === 'results' && (
                <>
                  <div className={styles.expansion}>
                    <p className={styles.expansionQ}>
                      {STYLE_EXPANSION_NOTE}<br /><br />
                      Was this more of a planned purchase, or an impulse moment?
                    </p>
                    <div className={styles.expansionBtns}>
                      <span data-demo="exploring" className={answered ? styles.selected : ''}>Exploring</span>
                      <span>Honest, maybe impulse</span>
                    </div>
                    {answered && (
                      <p className={styles.expansionReply}>Noted as a considered buy. PACK keeps this in mind for your next verdicts.</p>
                    )}
                  </div>

                  <div className={styles.scores}>
                    {SCORES.map((s, i) => (
                      <div key={s.key} className={`${styles.scoreItem} ${s.key === 'overall' ? styles.overall : ''}`}>
                        <div className={styles.scoreRow}>
                          <span className={styles.scoreLabel}>{s.label}</span>
                          <span className={styles.track}>
                            <span className={styles.fill} style={{ width: barsFilled ? `${s.value * 10}%` : 0, transitionDelay: `${i * 90}ms` }} />
                          </span>
                          <span className={styles.scoreValue}>{s.value.toFixed(1)}</span>
                          <svg className={styles.scoreChevron} width="12" height="12" viewBox="0 0 12 12" fill="none">
                            <path d="M3 4.5 6 7.5l3-3" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" />
                          </svg>
                        </div>
                      </div>
                    ))}
                  </div>

                  <div className={styles.verdict} data-demo="verdict"><p>{VERDICT}</p></div>
                  <div className={styles.noteBlock}>
                    <span className={styles.noteLabel}>Your archetype: Explorer</span>
                    <p className={styles.noteText}>{ARCHETYPE_NOTE}</p>
                  </div>

                  <div className={styles.actions}>
                    <span className={styles.btnPrimary}>Save to shopping history</span>
                    <span className={styles.btnSecondary} data-demo="to-looks">See looks on me</span>
                  </div>
                </>
              )}

              {view === 'looks' && (
                <>
                  <div className={styles.looks}>
                    <div className={styles.sectionLabel}>On you, with your wardrobe</div>
                    {LOOKS.map((look, i) => (
                      <div key={look.name} className={styles.outfit} data-demo={`look-${i}`}>
                        {dressed[i] ? (
                          look.images.map((src) => (
                            <div key={src} className={styles.figure}>
                              <img src={src} alt="" className={styles.lookPhoto} />
                            </div>
                          ))
                        ) : (
                          <div className={styles.figure}>
                            <div className={styles.lookWait}>
                              <div className={styles.spinner} />
                              <p>Dressing your avatar…</p>
                            </div>
                          </div>
                        )}
                        <div className={styles.pieces}>
                          {look.pieces.map((src, p) => (
                            <div key={src} className={`${styles.piece} ${p === 0 ? styles.isNew : ''}`}><img src={src} alt="" /></div>
                          ))}
                        </div>
                        <p className={styles.outfitName}>{look.name}</p>
                        <div className={styles.occasions}><span>{look.occasion}</span></div>
                        <p className={styles.outfitNote}>{look.note}</p>
                      </div>
                    ))}
                  </div>
                  <div className={styles.actions}>
                    <span className={styles.btnPrimary}>View full analysis in PACK</span>
                    <span className={styles.btnSecondary}>Back to analysis</span>
                  </div>
                </>
              )}
            </div>
          </div>

          {/* The pointer that clicks through the film */}
          <span
            className={`${styles.cursor} ${cursor.shown ? styles.cursorShown : ''} ${cursor.pressed ? styles.cursorPressed : ''}`}
            style={{ transform: `translate(${cursor.x}px, ${cursor.y}px)` }}
          >
            <svg width="18" height="22" viewBox="0 0 18 22">
              <path d="M1.5 1.5v16.2l4.3-4.1 2.9 6.6 2.7-1.2-2.9-6.5h6z" fill="#1A1A18" stroke="#FFFFFF" strokeWidth="1.2" strokeLinejoin="round" />
            </svg>
          </span>
        </div>
      </div>

      <figcaption className={styles.caption}>
        A real check: one dress, scored against a real wardrobe, then styled on its owner&apos;s avatar.
      </figcaption>
      <HoldNote holding={holding} played={played} duration={31000} />
    </figure>
  )
}
