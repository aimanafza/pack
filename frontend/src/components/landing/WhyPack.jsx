import { useEffect, useRef, useState } from 'react'
import { prefersReducedMotion } from './film.js'
import styles from './WhyPack.module.css'

const ITEM = (name) => `/landing/items/${name}.webp`
const LOOK = (name) => `/landing/looks/${name}.webp`

// True once the element has scrolled into view. It stays true, so each count
// plays once per page load and a reload plays it again.
function useSeen(ref) {
  const [seen, setSeen] = useState(false)
  useEffect(() => {
    const el = ref.current
    if (!el || typeof IntersectionObserver === 'undefined') {
      setSeen(true)
      return undefined
    }
    const io = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) {
        setSeen(true)
        io.disconnect()
      }
    }, { threshold: 0.4 })
    io.observe(el)
    return () => io.disconnect()
  }, [ref])
  return seen
}

// Counts from 1 up to `to` and stops there. Timers rather than animation frames,
// so it still finishes in a background tab.
function CountUp({ to, run, decimals = 0, prefix = '', delay = 0, ms = 1400 }) {
  const [value, setValue] = useState(1)

  useEffect(() => {
    if (!run) return undefined
    if (prefersReducedMotion()) {
      setValue(to)
      return undefined
    }
    let timer
    const start = Date.now() + delay
    const tick = () => {
      const t = Math.min(1, Math.max(0, (Date.now() - start) / ms))
      const eased = 1 - (1 - t) ** 3
      setValue(1 + (to - 1) * eased)
      if (t < 1) timer = setTimeout(tick, 30)
    }
    timer = setTimeout(tick, delay)
    return () => clearTimeout(timer)
  }, [run, to, delay, ms])

  const shown = decimals ? value.toFixed(decimals) : Math.round(value)
  return <>{prefix}{shown}</>
}

// A line of counted figures under the pictures
function Stats({ items }) {
  const ref = useRef(null)
  const seen = useSeen(ref)
  return (
    <figcaption ref={ref} className={styles.stats}>
      {items.map((s, i) => (
        <span key={s.label}>
          <strong><CountUp to={s.to} prefix={s.prefix} run={seen} delay={i * 150} /></strong>
          {s.label}
        </span>
      ))}
    </figcaption>
  )
}

// Pieces from the demo wardrobe, shown the way the Wardrobe page shows them
const CLOSET = [
  { src: ITEM('cream_knit'), name: 'Cream knit', type: 'Knitwear' },
  { src: ITEM('black_coat'), name: 'Wool overcoat', type: 'Outerwear' },
  { src: ITEM('dark_jeans'), name: 'Dark jeans', type: 'Denim' },
  { src: ITEM('leather_boots'), name: 'Ankle boots', type: 'Shoes' },
  { src: ITEM('polka_tank_top'), name: 'Polka tank', type: 'Tops' },
]

// 01: everything you own in one place, so nothing gets bought twice
function Closet() {
  return (
    <figure className={styles.figure}>
      <ul className={styles.strip}>
        {CLOSET.map((item) => (
          <li key={item.name} className={styles.stripItem}>
            <div className={styles.tile}>
              <img src={item.src} alt="" loading="lazy" />
            </div>
            <p className={styles.itemType}>{item.type}</p>
            <p className={styles.itemName}>{item.name}</p>
          </li>
        ))}
      </ul>
      <Stats items={[
        { to: 48, label: 'pieces' },
        { to: 6, label: 'categories' },
        { to: 1, label: 'place' },
      ]} />
    </figure>
  )
}

// The same scores the Shop analysis gives, out of 10
const SCORES = [
  { label: 'Versatility', value: 8.5 },
  { label: 'Style fit', value: 9 },
  { label: 'Gap fill', value: 7 },
  { label: 'Cost per wear', value: 7.5 },
  { label: 'Overall', value: 8, overall: true },
]

function Verdict() {
  const ref = useRef(null)
  const seen = useSeen(ref)
  return (
    <div ref={ref} className={styles.verdict}>
      <p className={styles.itemType}>The verdict</p>
      <p className={styles.verdictWord}>Worth it.</p>
      <ul className={styles.scores}>
        {SCORES.map((s, i) => (
          <li key={s.label} className={s.overall ? styles.overall : undefined}>
            <span className={styles.scoreLabel}>{s.label}</span>
            <span className={styles.track}>
              <span
                style={{ width: seen ? `${s.value * 10}%` : '0%', transitionDelay: `${i * 140}ms` }}
              />
            </span>
            <span className={styles.scoreValue}>
              <CountUp to={s.value} decimals={1} run={seen} delay={i * 140} ms={1100} />
            </span>
          </li>
        ))}
      </ul>
      <p className={styles.verdictStat}>
        <strong><CountUp to={6} run={seen} delay={SCORES.length * 140} /></strong>
        pieces it goes with
      </p>
    </div>
  )
}

// 02: the piece on its own, then on you, then the verdict
function Check() {
  return (
    <figure className={styles.figure}>
      <div className={styles.pair}>
        <div>
          <div className={styles.tile}>
            <img src={ITEM('red_cami')} alt="" loading="lazy" />
            <span className={styles.badge}>Checking</span>
          </div>
          <p className={styles.itemType}>In your cart</p>
          <p className={styles.itemName}>Ruffle silk cami, USD 85</p>
        </div>
        <div>
          <div className={styles.photo}>
            <img src={LOOK('lisa_gallery')} alt="" loading="lazy" />
          </div>
          <p className={styles.itemType}>On you</p>
          <p className={styles.itemName}>With the brown skirt you own</p>
        </div>
        <Verdict />
      </div>
    </figure>
  )
}

// 03: one pair of loafers, two different days, and what they cost each time they're worn
function Rewear() {
  return (
    <figure className={styles.figure}>
      <div className={styles.trio}>
        <div>
          <div className={styles.tile}>
            <img src={ITEM('black_loafers')} alt="" loading="lazy" />
          </div>
          <p className={styles.itemType}>The piece</p>
          <p className={styles.itemName}>Black penny loafers</p>
        </div>
        <div>
          <div className={styles.photo}>
            <img src={LOOK('rewear_saturday')} alt="" loading="lazy" />
          </div>
          <p className={styles.itemType}>Saturday</p>
          <p className={styles.itemName}>Digging for records</p>
        </div>
        <div>
          <div className={styles.photo}>
            <img src={LOOK('rewear_thursday')} alt="" loading="lazy" />
          </div>
          <p className={styles.itemType}>Thursday</p>
          <p className={styles.itemName}>Coffee before work</p>
        </div>
      </div>
      <Stats items={[
        { to: 180, prefix: 'USD ', label: 'once' },
        { to: 60, label: 'wears' },
        { to: 3, prefix: 'USD ', label: 'a wear' },
      ]} />
    </figure>
  )
}

const PRINCIPLES = [
  {
    num: '01',
    head: 'Know what you own.',
    body: 'Every piece in one place, so nothing gets bought twice or forgotten at the back.',
    Visual: Closet,
  },
  {
    num: '02',
    head: 'See it before you buy it.',
    body: 'Check a piece against your wardrobe before checkout, not after the return window.',
    Visual: Check,
  },
  {
    num: '03',
    head: 'Wear it more.',
    body: 'Fewer, better pieces, styled more ways. That is the whole idea.',
    Visual: Rewear,
  },
]

export default function WhyPack() {
  return (
    <section className={styles.section} aria-labelledby="why-title">
      <header className={styles.top}>
        <p className={styles.label}>Why PACK</p>
        <h2 id="why-title" className={styles.display}>
          Buy less. <em>Buy what works.</em>
        </h2>
      </header>

      <ol className={styles.list}>
        {PRINCIPLES.map(({ num, head, body, Visual }) => (
          <li key={num} className={styles.row}>
            <span className={styles.num} aria-hidden="true">{num}</span>
            <div className={styles.text}>
              <h3 className={styles.head}>{head}</h3>
              <p className={styles.body}>{body}</p>
            </div>
            <div className={styles.visual}>
              <Visual />
            </div>
          </li>
        ))}
      </ol>
    </section>
  )
}
