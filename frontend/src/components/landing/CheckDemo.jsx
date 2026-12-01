import { useEffect, useRef, useState } from 'react'
import { glide, prefersReducedMotion, wait } from './film.js'
import PhoneFrame, { AppNav, HomeBar, StatusBar, useWide } from './PhoneFrame.jsx'
import styles from './CheckDemo.module.css'

// The Check a purchase tab as a film on an iPhone (the foldable, opened flat, on
// desktop). Omar checked a suede jacket with the extension; in the PACK app the
// check lands on his Shop page, he opens it (scores, verdict, the jacket on him with
// his own clothes), sees his overshirt already does the job, and passes. The screens
// and copy follow pages/ShopPage (Your purchase checks) and ShoppingAnalysisPage.
// Plays on repeat while `active`; `onPlayed` fires after the first full pass.
// Nothing in it is clickable.

const ITEM = (name) => `/landing/items/${name}.webp`
const LOOK = (name) => `/landing/looks/${name}.webp`

const PRODUCT = {
  name: 'Suede chore jacket',
  brand: 'Marlowe Works',
  price: 'USD 240',
  image: ITEM('suede_chore_jacket'),
}

// Same order and labels as the result page's score breakdown
const SCORES = [
  ['Versatility', 8],
  ['Style fit', 8.5],
  ['Gap fill', 3.5],
  ['Brand quality', 7],
  ['Cost / outfit', 7],
  ['Colour harmony', 8],
  ['Overall', 6.5],
]

const VERDICT_FIRST = 'This jacket makes 11 outfits with what you already own, and the tan sits well with your cream and charcoal.'
const VERDICT = `${VERDICT_FIRST} The catch is your olive overshirt: it does the same job, in the same shape. Wait a week, and buy it only if you still want a second autumn layer.`

const LOOKS = [
  {
    image: LOOK('omar_lunch'),
    pieces: ['suede_chore_jacket', 'cream_knit', 'charcoal_trousers', 'burgundy_loafers'],
    name: 'Sunday lunch',
    occasion: 'Brunch',
    note: 'Suede over a cream knit is quietly rich, and the burgundy loafers pick up its warmth.',
  },
  {
    image: LOOK('omar_weekend'),
    pieces: ['suede_chore_jacket', 'grey_hoodie', 'dark_jeans', 'white_sneakers'],
    name: 'Weekend errands',
    occasion: 'Casual',
    note: 'Over a grey hoodie with cuffed denim it’s a weekend jacket, and it does your overshirt’s job. Which is the question.',
  },
]

export default function CheckDemo({ active = true, onPlayed }) {
  const wide = useWide()
  const scrollRef = useRef(null)
  const onPlayedRef = useRef(onPlayed)
  onPlayedRef.current = onPlayed

  const [scene, setScene] = useState('list') // list | result
  const [arrived, setArrived] = useState(false) // the new check is on the list
  const [bars, setBars] = useState(false)
  const [dressed, setDressed] = useState(0)
  const [passed, setPassed] = useState(false)
  const [press, setPress] = useState('')

  useEffect(() => {
    if (prefersReducedMotion()) {
      setScene('result'); setArrived(true); setBars(true); setDressed(LOOKS.length)
      onPlayedRef.current?.()
      return undefined
    }
    if (!active) return undefined
    let alive = true
    const ok = () => alive
    const tap = async (name) => { setPress(name); await wait(220); setPress('') }
    const scrollTo = async (step, ms = 1100) => {
      const el = scrollRef.current
      if (!el) return
      const target = step === 'end' ? el.scrollHeight : (el.querySelector(`[data-step="${step}"]`)?.offsetTop ?? 0) - 10
      await glide(el, target, ms, ok)
    }

    async function once() {
      setScene('list'); setArrived(false); setBars(false); setDressed(0); setPassed(false)
      await wait(900); if (!alive) return
      // The check from the extension lands on his Shop page
      setArrived(true); await wait(2200); if (!alive) return
      await tap('details')

      // The result
      setScene('result'); await wait(80); if (!alive) return
      if (scrollRef.current) scrollRef.current.scrollTop = 0
      setBars(true); await wait(1800); if (!alive) return
      await scrollTo('verdict'); await wait(3400); if (!alive) return
      await scrollTo('looks'); await wait(900); if (!alive) return
      for (let i = 1; i <= LOOKS.length; i++) { setDressed(i); await wait(900); if (!alive) return }
      await wait(1200); if (!alive) return
      await scrollTo('end', 1600); await wait(1800); if (!alive) return

      // Back to the list, and the decision
      await tap('back'); setScene('list'); await wait(1300); if (!alive) return
      await tap('no'); setPassed(true); await wait(3000)
    }

    async function loop() {
      let first = true
      while (alive) {
        await once()
        if (alive && first) { first = false; onPlayedRef.current?.() }
      }
    }
    loop()
    return () => { alive = false }
  }, [active])

  const lookBlocks = LOOKS.map((look, i) => (
    <div key={look.name} className={styles.outfit}>
      <div className={styles.lookBox}>
        {dressed > i ? (
          <img src={look.image} alt="" className={styles.lookImg} />
        ) : (
          <p className={styles.dressing}>Dressing your avatar…</p>
        )}
      </div>
      <div className={styles.thumbs}>
        {look.pieces.map((p, n) => (
          <span key={p} className={n === 0 ? styles.thumbNew : undefined}><img src={ITEM(p)} alt="" /></span>
        ))}
      </div>
      <p className={styles.outfitName}>{look.name}</p>
      <span className={styles.occasion}>{look.occasion}</span>
      <p className={styles.outfitNote}>{look.note}</p>
    </div>
  ))

  const analysis = (
    <>
      <section className={styles.section}>
        <p className={styles.label}>Score breakdown</p>
        {SCORES.map(([label, value], i) => (
          <div key={label} className={`${styles.scoreRow} ${label === 'Overall' ? styles.overall : ''}`}>
            <span className={styles.scoreLabel}>{label}</span>
            <span className={styles.track}>
              <span style={{ width: bars ? `${value * 10}%` : 0, transitionDelay: `${i * 80}ms` }} />
            </span>
            <span className={styles.scoreValue}>{value.toFixed(1)}</span>
          </div>
        ))}
      </section>
      <section className={styles.section} data-step="verdict">
        <p className={styles.label}>Verdict</p>
        <p className={styles.verdict}>{VERDICT}</p>
      </section>
      <section className={styles.section}>
        <p className={styles.label}>Your archetype: Curator</p>
        <p className={styles.note}>You buy slowly and wear things hard, so a new piece earns its place by the outfits it makes, not by how it looks on the hanger.</p>
      </section>
      <section className={`${styles.section} ${styles.last}`} data-step="looks">
        <p className={styles.label}>On you, with your wardrobe</p>
        <div className={styles.looks}>{lookBlocks}</div>
      </section>
    </>
  )

  const product = (
    <div className={styles.product}>
      <div className={styles.productImg}><img src={PRODUCT.image} alt="" /></div>
      <div className={styles.productText}>
        <p className={styles.brand}>{PRODUCT.brand}</p>
        <p className={styles.productName}>{PRODUCT.name}</p>
        <p className={styles.price}>{PRODUCT.price}</p>
      </div>
      <span className={styles.shopBtn}>Shop at {PRODUCT.brand}</span>
    </div>
  )

  return (
    <div
      className={`${styles.demo} ${wide ? styles.duo : ''}`}
      role="img"
      aria-label="Omar's PACK Shop page on a phone. A purchase check for a tan suede chore jacket arrives, marked Sleep on it. Opened, it scores the jacket against his wardrobe, notes his olive overshirt already does the same job, and shows the jacket on him with his own clothes. He goes back and answers No to Bought it, so it's marked Passed."
    >
      <PhoneFrame wide={wide}>
        <StatusBar time="6:20" inFlow />

        {scene === 'list' && (
          <div className={styles.list}>
            <div className={styles.shopHead}>
              <p className={styles.label}>Shop</p>
              <p className={styles.shopTitle}>Buy less. Buy what works.</p>
              <p className={styles.shopIntro}>Every pick here is checked against the clothes you already own.</p>
              <div className={styles.pills}>
                <span>What&apos;s missing</span>
                <span>Secondhand nearby</span>
                <span className={styles.pillOn}>Your checks</span>
              </div>
            </div>

            <div className={styles.checks}>
              <p className={styles.label}>Your purchase checks</p>
              <div className={styles.rows}>
                {arrived && (
                  <div className={`${styles.row} ${styles.rowNew}`}>
                    <span className={styles.rowImg}><img src={PRODUCT.image} alt="" /></span>
                    <div className={styles.rowText}>
                      <p className={styles.rowName}>{PRODUCT.name}</p>
                      <p className={styles.rowMeta}>{PRODUCT.brand} · Dec 1</p>
                      <p className={styles.rowVerdict}>Sleep on it</p>
                      <p className={styles.rowFirst}>{VERDICT_FIRST}</p>
                      {passed ? (
                        <span className={styles.tag}>Passed</span>
                      ) : (
                        <p className={styles.bought}>
                          Bought it? <span>Yes</span> <span className={press === 'no' ? styles.pressedText : ''}>No</span>
                        </p>
                      )}
                    </div>
                    <span className={`${styles.details} ${press === 'details' ? styles.pressedText : ''}`}>Details</span>
                  </div>
                )}
                <div className={styles.row}>
                  <span className={styles.rowImg}><img src={ITEM('white_tee')} alt="" /></span>
                  <div className={styles.rowText}>
                    <p className={styles.rowName}>Heavyweight white tee</p>
                    <p className={styles.rowMeta}>Common Thread · Nov 20</p>
                    <p className={styles.rowVerdict}>Worth it</p>
                    <span className={styles.tag}>Bought</span>
                  </div>
                  <span className={styles.details}>Details</span>
                </div>
              </div>
            </div>
          </div>
        )}

        {scene === 'result' && (
          <div className={styles.result}>
            {wide ? (
              <>
                <div className={styles.side}>
                  <p className={`${styles.backLink} ${press === 'back' ? styles.pressedText : ''}`}>Shop</p>
                  {product}
                </div>
                <div className={styles.main} ref={scrollRef}>{analysis}</div>
              </>
            ) : (
              <div className={styles.main} ref={scrollRef}>
                <p className={`${styles.backLink} ${press === 'back' ? styles.pressedText : ''}`}>Shop</p>
                {product}
                {analysis}
              </div>
            )}
          </div>
        )}

        <AppNav active="Shop" />
        <HomeBar />
      </PhoneFrame>
    </div>
  )
}
