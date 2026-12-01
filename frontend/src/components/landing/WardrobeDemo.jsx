import { useEffect, useRef, useState } from 'react'
import PhoneFrame, { AppNav, HomeBar, StatusBar, useWide } from './PhoneFrame.jsx'
import styles from './WardrobeDemo.module.css'

// The Know your wardrobe tab: a working copy of the Wardrobe page, on an iPhone
// (the foldable, opened flat, on desktop), that fills itself in. Pieces are added one at a time, PACK reads each one, and the Style DNA below
// sharpens with every piece. The pieces and the final read are a real member's
// (her Style DNA headline, palette and keywords); it plays on repeat while the tab
// is on screen. Nothing in it is clickable.

const ITEM = (name) => `/landing/items/${name}.webp`

// Already in the wardrobe when the film starts
const START = [
  { id: 'dress', name: 'Cotton dress', category: 'Dress', image: ITEM('cotton_dress') },
  { id: 'bag', name: 'Daily wear bag', category: 'Bag', image: ITEM('daily_wear_bag') },
]

// Added one by one. Each carries what PACK reads off it, and what that teaches it.
const ADDS = [
  {
    item: { id: 'polka', name: 'Polka tank top', category: 'Top', image: ITEM('polka_tank_top') },
    read: 'Top. White with black polka dots, cotton.',
    learns: { swatch: null, keyword: 'Polka dots', headline: 'Graphic, black and white' },
  },
  {
    item: { id: 'skirt', name: 'Brown midi skirt', category: 'Bottom', image: ITEM('brown_skirt') },
    read: 'Bottom. Chocolate brown, asymmetric hem.',
    learns: { swatch: '#8B4513', keyword: 'Warm browns', headline: 'Graphic, softened with brown' },
  },
  {
    item: { id: 'cami', name: 'Red ruched cami', category: 'Top', image: ITEM('red_cami') },
    read: 'Top. Crimson, ruched, asymmetric hem.',
    learns: { swatch: '#DC143C', keyword: 'A red accent', headline: 'Classic colours, bold accents' },
  },
  {
    item: { id: 'halter', name: 'Sequin halter top', category: 'Top', image: ITEM('teal_halter') },
    read: 'Top. Teal, beaded floral, halter neck.',
    learns: { swatch: null, keyword: 'Pattern mixing', headline: 'Playful, pattern-led' },
  },
  {
    item: { id: 'heels', name: 'Dalmatian kitten heels', category: 'Shoes', image: ITEM('dalmatian_heels') },
    read: 'Shoes. Ivory and black calf hair, kitten heel.',
    learns: { swatch: null, keyword: 'Playful sophistication', headline: 'Playful, but polished' },
  },
  {
    item: { id: 'redbag', name: 'Burgundy shoulder bag', category: 'Bag', image: ITEM('red_bag') },
    read: 'Bag. Burgundy leather, buckle detail.',
    learns: { swatch: null, keyword: 'Confident versatility', headline: 'Elevated Casual Maximalist' },
  },
]

const START_DNA = {
  swatches: ['#1A1A18', '#FFFFFF'],
  keywords: [],
  headline: 'Getting to know you',
}

const FILTERS = ['All', 'Tops', 'Bottoms', 'Dresses', 'Shoes', 'Bags']

const plural = (n) => `${n} ${n === 1 ? 'item' : 'items'}`

const prefersReducedMotion = () =>
  typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

// The read after a given number of pieces have been added
function dnaAfter(count) {
  const dna = { swatches: [...START_DNA.swatches], keywords: [], headline: START_DNA.headline }
  ADDS.slice(0, count).forEach(({ learns }) => {
    if (learns.swatch) dna.swatches.push(learns.swatch)
    dna.keywords.push(learns.keyword)
    dna.headline = learns.headline
  })
  return dna
}

export default function WardrobeDemo({ active = true, onPlayed }) {
  // Desktop shows the foldable: the closet on one screen, the style DNA on the other
  const wide = useWide()
  const onPlayedRef = useRef(onPlayed)
  onPlayedRef.current = onPlayed
  const [added, setAdded] = useState(0) // pieces fully added and learned from
  const [reading, setReading] = useState(null) // index of the piece being read, or null
  const [status, setStatus] = useState('')
  const [pressed, setPressed] = useState(false)

  useEffect(() => {
    if (prefersReducedMotion()) {
      setAdded(ADDS.length)
      setStatus(ADDS[ADDS.length - 1].read)
      onPlayedRef.current?.()
      return undefined
    }
    // Plays only while its section is the one on screen
    if (!active) return undefined
    let alive = true
    const wait = (ms) => new Promise((r) => setTimeout(r, ms))

    async function loop() {
      while (alive) {
        setAdded(0)
        setReading(null)
        setStatus('')
        await wait(900); if (!alive) return
        for (let i = 0; i < ADDS.length; i++) {
          setPressed(true)
          await wait(220); if (!alive) return
          setPressed(false)
          setReading(i)
          setStatus('Reading the piece…')
          await wait(1300); if (!alive) return
          setReading(null)
          setAdded(i + 1)
          setStatus(ADDS[i].read)
          await wait(1500); if (!alive) return
        }
        // Every piece is in: it has played through once
        onPlayedRef.current?.()
        await wait(3200)
      }
    }
    loop()
    return () => { alive = false }
  }, [active])

  const items = [...START, ...ADDS.slice(0, added).map((a) => a.item)]
  const incoming = reading != null ? ADDS[reading].item : null
  const dna = dnaAfter(added)
  const learnedFrom = START.length + added
  const total = START.length + ADDS.length

  return (
    <div
      className={`${styles.demo} ${wide ? styles.duo : ''}`}
      role="img"
      aria-label="The PACK wardrobe filling in on a phone: pieces are added one at a time, PACK reads each one, and the style profile sharpens to Elevated Casual Maximalist."
    >
      <PhoneFrame wide={wide}>
        <StatusBar time="9:41" inFlow />
        <div className={styles.app}>
          {/* The closet: on the foldable, the left-hand screen */}
          <div className={styles.closet}>
            <div className={styles.header}>
              <div>
                <p className={styles.pageLabel}>The Wardrobe</p>
                <p className={styles.headline}>My Closet</p>
              </div>
              <div className={styles.headerRight}>
                <span className={styles.count}>{plural(items.length + (incoming ? 1 : 0))}</span>
                <span className={`${styles.addBtn} ${pressed ? styles.addBtnPressed : ''}`}>Add item</span>
              </div>
            </div>

            <div className={styles.filters}>
              {FILTERS.map((f, i) => (
                <span key={f} className={i === 0 ? styles.pillOn : styles.pill}>{f}</span>
              ))}
            </div>

            <div className={styles.grid}>
              {items.map((item) => (
                <div key={item.id} className={styles.card}>
                  <div className={styles.imageWrap}><img src={item.image} alt="" /></div>
                  <p className={styles.name}>{item.name}</p>
                  <p className={styles.category}>{item.category}</p>
                </div>
              ))}
              {incoming && (
                <div key={`${incoming.id}-reading`} className={`${styles.card} ${styles.cardNew}`}>
                  <div className={`${styles.imageWrap} ${styles.reading}`}>
                    <img src={incoming.image} alt="" />
                    <span className={styles.scan} />
                  </div>
                  <p className={`${styles.name} ${styles.placeholderLine}`} />
                  <p className={`${styles.category} ${styles.placeholderLineShort}`} />
                </div>
              )}
              {Array.from({ length: Math.max(0, total - items.length - (incoming ? 1 : 0)) }).map((_, i) => (
                <div key={`empty-${i}`} className={styles.card}>
                  <div className={`${styles.imageWrap} ${styles.empty}`} />
                </div>
              ))}
            </div>

            <p key={status} className={styles.status}>{status || '\u00a0'}</p>
          </div>

          {/* What PACK has learned so far: on the foldable, the right-hand screen */}
          <div className={styles.dnaCol}>
            <div className={styles.dna}>
              <div className={styles.dnaTop}>
                <p className={styles.pageLabel}>Your style DNA</p>
                <p className={styles.learned}>Learned from {plural(learnedFrom).replace('item', 'piece')}</p>
              </div>
              <div className={styles.meter}><span style={{ width: `${(learnedFrom / total) * 100}%` }} /></div>
              <p key={dna.headline} className={styles.dnaHeadline}>{dna.headline}</p>
              <div className={styles.dnaRow}>
                <div className={styles.swatches}>
                  {dna.swatches.map((hex) => <span key={hex} className={styles.swatch} style={{ background: hex }} />)}
                </div>
                <div className={styles.keywords}>
                  {dna.keywords.slice(-3).map((kw) => <span key={kw} className={styles.keyword}>{kw}</span>)}
                </div>
              </div>
            </div>
          </div>
        </div>
        <AppNav active="Wardrobe" />
        <HomeBar />
      </PhoneFrame>
    </div>
  )
}
