import { useEffect, useRef, useState } from 'react'
import { glide, prefersReducedMotion, wait } from './film.js'
import PhoneFrame, { HomeBar, StatusBar, useWide } from './PhoneFrame.jsx'
import styles from './TripDemo.module.css'

// The Pack a trip tab as a film that walks the real flow: New Trip (an itinerary PDF
// is read and fills the form, a bag and reserved space are added, inspiration is
// uploaded), the stylist builds the looks, each day is approved or passed (day two
// keeps four pieces and swaps one), then packing mode. The screens and copy follow
// pages/NewTripPage, SwipeReviewPage and PackingPage, and it ends on the trip at a
// glance. It plays on an iPhone (the foldable, opened flat, on desktop). Plays on repeat while `active`;
// `onPlayed` fires after the first full pass. Nothing in it is clickable.
//
// Note: reading an itinerary PDF is shown here but isn't built in the app yet.

const ITEM = (name) => `/landing/items/${name}.webp`
const LOOK = (name) => `/landing/looks/${name}.webp`

const OCCASIONS = ['Formal events', 'Dinners out', 'Casual days', 'Sightseeing']
const ON_OCCASIONS = ['Formal events', 'Casual days']
const INSPO = [LOOK('inspo_black_coat'), LOOK('inspo_brown_trench')]
const LOADING_LINES = ['Reviewing your wardrobe.', 'Reading the destination.', 'Balancing the weight.', 'Building your looks.']
const RESTYLE_LINES = ['Revisiting your wardrobe...', 'Finding the perfect combination...', 'Styling your new look...']

const DAY1 = [
  { id: 'gown', name: 'Black and ivory gown', cat: 'Dress', kg: 0.7, image: ITEM('gala_gown'), why: 'The ivory panels move when you walk. Made for a gala staircase.' },
  { id: 'clutch', name: 'Floral clutch', cat: 'Bag', kg: 0.2, image: ITEM('floral_clutch') },
  { id: 'heels', name: 'Black slingback heels', cat: 'Shoes', kg: 0.3, image: ITEM('black_heels') },
]
const DAY2 = [
  { id: 'coat', name: 'Black wool overcoat', cat: 'Outerwear', kg: 1.2, image: ITEM('black_coat'), why: 'Warm enough for 8°C, and it covers the gown on the way home.' },
  { id: 'top', name: 'Black lace corset top', cat: 'Top', kg: 0.2, image: ITEM('lace_corset') },
  { id: 'jeans', name: 'Black wide-leg jeans', cat: 'Bottom', kg: 0.5, image: ITEM('black_jeans') },
  { id: 'sambas', name: 'Sambas', cat: 'Shoes', kg: 0.6, image: ITEM('sambas') },
  { id: 'bag', name: 'Daily wear bag', cat: 'Bag', kg: 0.4, image: ITEM('daily_wear_bag') },
]
const LOAFERS = { id: 'loafers', name: 'Black loafers', cat: 'Shoes', kg: 0.4, image: ITEM('loafers'), why: 'Loafers keep the coat polished for brunch, and they’re 0.2 kg lighter.' }
const DAY2_SWAPPED = DAY2.map((p) => (p.id === 'sambas' ? LOAFERS : p))
const KEEP = ['coat', 'top', 'jeans', 'bag']

const kg = (items) => Math.round(items.reduce((t, p) => t + p.kg, 0) * 10) / 10
const PACKED = [...DAY1, ...DAY2_SWAPPED]
const CLOTHES_KG = kg(PACKED) // 3.9
const RESERVED = 'Makeup, toiletries, nightwear, underwear'

// The ending: each day's look and why, as the trip page shows them
const TRIP_DAYS = [
  { day: 'Day 1 · Gala night', weather: '6° · Clear', look: LOOK('gala_night'), why: 'The ivory panels move when you walk. Made for a gala staircase.' },
  { day: 'Day 2 · Brunch, flight home', weather: '8° · Cloudy', look: LOOK('nyc_day2_swap'), why: 'The coat covers the gown on the way home, and loafers keep brunch polished.' },
]

export default function TripDemo({ active = true, onPlayed }) {
  const wide = useWide()
  const formRef = useRef(null)
  // The review screen's look-and-pieces area; on phones it scrolls, like Style your day
  const splitRef = useRef(null)
  // Packing mode's checklist; it follows each item as it's ticked when it can't show them all
  const checklistRef = useRef(null)
  const onPlayedRef = useRef(onPlayed)
  onPlayedRef.current = onPlayed

  // form | loading | day1 | day2 | done | pack | trip
  const [scene, setScene] = useState('form')
  const [f, setF] = useState({}) // what's filled in on the New Trip form
  const [line, setLine] = useState(0)
  const [bag1, setBag1] = useState(false) // day one added to the bag
  const [sheet, setSheet] = useState(false) // "Not feeling this one?"
  const [keep, setKeep] = useState(null) // null | [] of kept ids (the keep modal)
  const [restyling, setRestyling] = useState(false)
  const [swapped, setSwapped] = useState(false)
  const [bag2, setBag2] = useState(false)
  const [packed, setPacked] = useState(0)
  const [press, setPress] = useState('') // which button is being pressed

  useEffect(() => {
    if (prefersReducedMotion()) {
      setScene('trip'); setPacked(PACKED.length)
      onPlayedRef.current?.()
      return undefined
    }
    if (!active) return undefined
    let alive = true
    const ok = () => alive
    const tap = async (name) => { setPress(name); await wait(220); setPress('') }
    const fill = (patch) => setF((x) => ({ ...x, ...patch }))
    // Phones: scroll the review from the look down to the pieces (desktop shows both)
    const review = async (where, ms = 1000) => {
      const el = splitRef.current
      if (!el || el.scrollHeight <= el.clientHeight + 4) return
      if (where === 'top') return glide(el, 0, ms, ok)
      const target = el.querySelector(`[data-step="${where}"]`)
      if (target) await glide(el, target.offsetTop - 6, ms, ok)
    }
    const scrollTo = async (key, ms = 900) => {
      const box = formRef.current
      const el = box?.querySelector(`[data-step="${key}"]`)
      if (el) await glide(box, el.offsetTop - 12, ms, ok)
    }

    async function once() {
      setScene('form'); setF({}); setLine(0); setBag1(false); setSheet(false); setKeep(null)
      setRestyling(false); setSwapped(false); setBag2(false); setPacked(0)
      if (formRef.current) formRef.current.scrollTop = 0
      await wait(700); if (!alive) return

      // The itinerary lands and fills the form
      fill({ pdf: 'dropped' }); await wait(500); if (!alive) return
      fill({ pdf: 'reading' }); await wait(1700); if (!alive) return
      fill({ pdf: 'read', name: true }); await wait(320); if (!alive) return
      fill({ destination: true }); await wait(320); if (!alive) return
      fill({ dates: true }); await wait(320); if (!alive) return
      fill({ climate: true }); await wait(320); if (!alive) return
      fill({ occasions: true }); await wait(320); if (!alive) return
      fill({ notes: true }); await wait(900); if (!alive) return

      // A carry-on, and room kept back for the things that aren't outfits
      await scrollTo('bags'); if (!alive) return
      await tap('carryon'); fill({ bag: true }); await wait(800); if (!alive) return
      fill({ reservedTyped: true }); await wait(700); if (!alive) return
      await tap('add'); fill({ reserved: true }); await wait(500); if (!alive) return
      fill({ total: true }); await wait(1400); if (!alive) return

      // Inspiration, uploading one by one
      await scrollTo('inspo'); if (!alive) return
      for (let i = 1; i <= INSPO.length; i++) {
        fill({ inspo: i, uploading: true }); await wait(600); if (!alive) return
        fill({ uploading: false }); await wait(250); if (!alive) return
      }
      await wait(500); if (!alive) return
      await scrollTo('submit', 600); if (!alive) return
      await tap('plan'); fill({ creating: true }); await wait(900); if (!alive) return

      // The stylist at work
      setScene('loading')
      for (let i = 0; i < LOADING_LINES.length; i++) { setLine(i); await wait(850); if (!alive) return }

      // Day one: the gala. Into the bag.
      setScene('day1'); await wait(60); if (splitRef.current) splitRef.current.scrollTop = 0
      await wait(1700); if (!alive) return
      await review('items'); await wait(1600); if (!alive) return
      await tap('add1'); setBag1(true); await wait(900); if (!alive) return

      // Day two: pass, keep four pieces, swap the trainers
      setScene('day2'); if (splitRef.current) splitRef.current.scrollTop = 0
      await wait(1700); if (!alive) return
      await review('items'); await wait(1400); if (!alive) return
      await tap('pass'); setSheet(true); await wait(1300); if (!alive) return
      await tap('restyle'); setSheet(false); setKeep([]); await wait(600); if (!alive) return
      for (let i = 1; i <= KEEP.length; i++) { setKeep(KEEP.slice(0, i)); await wait(380); if (!alive) return }
      await wait(400); if (!alive) return
      await tap('restyleWith'); setKeep(null); setRestyling(true)
      await review('top', 500)
      for (let i = 0; i < RESTYLE_LINES.length; i++) { setLine(i); await wait(750); if (!alive) return }
      setRestyling(false); setSwapped(true); await wait(1800); if (!alive) return
      await review('loafers'); await wait(1600); if (!alive) return
      await tap('add2'); setBag2(true); await wait(900); if (!alive) return

      // Packed
      setScene('done'); await wait(2200); if (!alive) return
      await tap('start'); setScene('pack'); await wait(900); if (!alive) return
      if (checklistRef.current) checklistRef.current.scrollTop = 0
      for (let i = 1; i <= PACKED.length; i++) {
        setPacked(i)
        const list = checklistRef.current
        const row = list?.children[i - 1]
        if (row && list.scrollHeight > list.clientHeight + 4) glide(list, row.offsetTop - list.clientHeight / 2, 280, ok)
        await wait(330); if (!alive) return
      }
      await wait(1600); if (!alive) return

      // The whole trip at a glance
      setScene('trip'); await wait(5200)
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

  const day2 = swapped ? DAY2_SWAPPED : DAY2
  const bagCount = (bag1 ? DAY1.length : 0) + (bag2 ? DAY2_SWAPPED.length : 0)
  // Like the real review screen, the weight counts what's already in the bag
  const used = kg([...(bag1 ? DAY1 : []), ...(bag2 ? DAY2_SWAPPED : [])])

  return (
    <div
      className={styles.demo}
      role="img"
      aria-label="PACK planning a two-day trip. An itinerary PDF called Gala night in NYC is read and fills in the trip; a carry-on is added with 4 kg kept for makeup, toiletries, nightwear and underwear; inspiration photos upload. PACK styles the gala night in a black and ivory gown with a floral clutch, which goes in the bag. Day two is passed, four pieces are kept and the trainers are swapped for loafers. Then the bag is packed: 9.9 kg of 10 kg."
    >
      <PhoneFrame wide={wide}>
      <StatusBar time="8:12" inFlow />
      <div className={styles.stage}>
        {/* ── New Trip ─────────────────────────────── */}
        {scene === 'form' && (
          <div className={styles.form} ref={formRef}>
            <p className={styles.back}>Plan</p>
            <p className={styles.eyebrow}>New Trip</p>
            <p className={styles.title}>Where are you going?</p>

            <div className={`${styles.drop} ${f.pdf ? styles.dropFull : ''}`}>
              {!f.pdf && <span>Drop your itinerary here</span>}
              {f.pdf && (
                <div className={`${styles.file} ${f.pdf === 'dropped' ? styles.fileIn : ''}`}>
                  <span className={styles.pdfIcon}>PDF</span>
                  <span className={styles.fileText}>
                    <span className={styles.fileName}>Gala night in NYC.pdf</span>
                    <span className={styles.fileMeta}>{f.pdf === 'read' ? 'Read · trip details filled in' : f.pdf === 'reading' ? 'Reading your itinerary…' : '214 KB'}</span>
                  </span>
                  {f.pdf === 'reading' && <span className={styles.scan} />}
                </div>
              )}
            </div>

            <Field label="Trip Name" value={f.name && 'Gala night in NYC'} placeholder="Paris in June" />
            <Field label="Destination" value={f.destination && 'New York, USA'} placeholder="Paris, France" />
            <div className={styles.two}>
              <Field label="Depart" value={f.dates && 'Fri 14 Nov'} placeholder="dd/mm" />
              <Field label="Return" value={f.dates && 'Sat 15 Nov'} placeholder="dd/mm" />
            </div>
            <Field label="Climate" value={f.climate && 'Cold'} placeholder="Select climate" />
            <div className={styles.field}>
              <p className={styles.label}>Occasions</p>
              <div className={styles.pills}>
                {OCCASIONS.map((o) => (
                  <span key={o} className={f.occasions && ON_OCCASIONS.includes(o) ? styles.pillOn : styles.pill}>{o}</span>
                ))}
              </div>
            </div>
            <div className={styles.field}>
              <p className={styles.label}>Notes to Your Stylist</p>
              <p className={`${styles.input} ${styles.textarea} ${f.notes ? styles.filled : ''}`}>
                {f.notes ? 'Black-tie gala on Friday night. Brunch and the flight home on Saturday.' : 'I have a wedding on Saturday. I want to pack light but look put-together every day.'}
              </p>
            </div>

            <div className={styles.field} data-step="bags">
              <p className={styles.label}>Your Bags</p>
              <p className={styles.sub}>Add every bag you&apos;re travelling with.</p>
              <div className={styles.bagCards}>
                <span className={`${styles.bagCard} ${f.bag ? styles.bagCardOn : ''} ${press === 'carryon' ? styles.pressed : ''}`}>Carry-On<small>10kg limit</small></span>
                <span className={styles.bagCard}>Checked Bag<small>23kg limit</small></span>
                <span className={styles.bagCard}>Handbag<small>5kg limit</small></span>
              </div>
              {f.bag && (
                <div className={styles.bagRow}>
                  <span className={styles.bagName}>Carry-On</span>
                  <span className={styles.mini}>Limit <b>10</b> kg</span>
                  <span className={styles.mini}>Empty <b>2</b> kg</span>
                  <span className={styles.eq}>= 8 kg</span>
                </div>
              )}
            </div>

            {f.bag && (
              <div className={styles.field}>
                <p className={styles.label}>Reserved Space</p>
                <p className={styles.sub}>Laptop, toiletries, shoes. Things that take weight but aren&apos;t outfits.</p>
                {f.reserved ? (
                  <div className={styles.reservedRow}><span>{RESERVED}</span><b>4 kg</b></div>
                ) : (
                  <div className={styles.reservedAdd}>
                    <span className={`${styles.input} ${f.reservedTyped ? styles.filled : ''}`}>{f.reservedTyped ? RESERVED : 'Item name'}</span>
                    <span className={`${styles.input} ${styles.kgInput} ${f.reservedTyped ? styles.filled : ''}`}>{f.reservedTyped ? '4' : 'kg'}</span>
                    <span className={`${styles.btnSmall} ${press === 'add' ? styles.pressed : ''}`}>Add</span>
                  </div>
                )}
              </div>
            )}

            {f.total && (
              <div className={styles.total}>
                <p className={styles.label}>Total Available for Clothes</p>
                <p className={styles.totalNum}>4 kg</p>
                <p className={styles.totalLine}>Carry-On: 10 kg − 2 kg bag = 8 kg</p>
                <p className={styles.totalLine}>Reserved: −4 kg</p>
                <p className={styles.totalLine}><b>Total: 4 kg available for clothing</b></p>
              </div>
            )}

            <div className={styles.field} data-step="inspo">
              <p className={styles.label}>Style Inspiration</p>
              <p className={styles.sub}>Drop your Pinterest screenshots, moodboards, or outfit inspo. Your stylist will study the vibe.</p>
              <div className={styles.inspoDrop}>
                {f.inspo ? `Add more (${5 - f.inspo} remaining)` : 'Drop images here or click to browse'}
              </div>
              <div className={styles.thumbs}>
                {INSPO.slice(0, f.inspo || 0).map((src, i) => (
                  <span key={src} className={styles.thumb}>
                    <img src={src} alt="" />
                    {f.uploading && i === f.inspo - 1 && <span className={styles.uploading}><span className={styles.spinner} /></span>}
                  </span>
                ))}
              </div>
            </div>

            <span data-step="submit" className={`${styles.planBtn} ${press === 'plan' ? styles.pressed : ''}`}>
              {f.creating ? 'Creating your trip...' : 'Plan This Trip'}
            </span>
          </div>
        )}

        {/* ── The stylist at work ───────────────────── */}
        {scene === 'loading' && (
          <div className={styles.loading}>
            <p className={styles.eyebrow}>New York</p>
            <p className={styles.label}>Your Stylist</p>
            <p key={line} className={styles.loadingLine}>{LOADING_LINES[line]}</p>
            <span className={styles.loadingBar}><span /></span>
            <p className={styles.sub}>1 night · Formal events, Casual days</p>
          </div>
        )}

        {/* ── Review: approve or pass ───────────────── */}
        {(scene === 'day1' || scene === 'day2') && (
          <div className={styles.review}>
            <div className={styles.reviewHead}>
              <span>{scene === 'day1' ? 'Day 1 · Gala night' : 'Day 2 · Brunch, flight home'}</span>
              <span className={styles.tag}>{scene === 'day1' ? 'Formal' : 'Casual'}</span>
              <span className={`${styles.bagCount} ${bagCount ? styles.bagCountOn : ''}`}>Bag ({bagCount})</span>
            </div>
            <div className={styles.split} ref={splitRef}>
              <div className={styles.lookCol}>
                <img
                  key={scene === 'day1' ? 'gala' : swapped ? 'swap' : 'first'}
                  src={scene === 'day1' ? LOOK('gala_night') : swapped ? LOOK('nyc_day2_swap') : LOOK('nyc_day2')}
                  alt=""
                  className={`${styles.look} ${swapped && scene === 'day2' ? styles.lookNew : ''}`}
                />
                {restyling && (
                  <div className={styles.restyle}>
                    <p className={styles.label}>Building around these</p>
                    <div className={styles.keptStack}>
                      {DAY2.filter((p) => KEEP.includes(p.id)).map((p) => <span key={p.id}><img src={p.image} alt="" /></span>)}
                    </div>
                    <p key={line} className={styles.loadingLineSmall}>{RESTYLE_LINES[line]}</p>
                  </div>
                )}
              </div>
              <div className={styles.itemsCol} data-step="items">
                {(scene === 'day1' ? DAY1 : day2).map((p, i) => (
                  <div key={p.id} data-step={p.id} className={`${styles.itemRow} ${p.id === 'loafers' ? styles.itemNew : ''}`}>
                    <span className={styles.itemThumb}><img src={p.image} alt="" /></span>
                    <span className={styles.itemText}>
                      <span className={styles.itemName}>{p.name}{p.id === 'loafers' && <em> New</em>}</span>
                      <span className={styles.itemMeta}>{p.cat} · {p.kg} kg</span>
                      {(i === 0 || p.id === 'loafers') && p.why && <span className={styles.why}>&ldquo;{p.why}&rdquo;</span>}
                    </span>
                  </div>
                ))}
                <div className={styles.weight}>
                  <p className={styles.label}>Weight</p>
                  <span className={styles.meter}><span style={{ width: `${Math.min(100, (used / 4) * 100)}%` }} className={used > 4 ? styles.over : ''} /></span>
                  <p className={styles.weightLine}>{used} kg of 4 kg · {bagCount} items packed</p>
                </div>
              </div>
            </div>
            <div className={styles.footer}>
              <span className={`${styles.passBtn} ${press === 'pass' ? styles.pressed : ''}`}>Pass</span>
              <span className={`${styles.addBtn} ${press === 'add1' || press === 'add2' ? styles.pressed : ''}`}>Add to bag</span>
            </div>

            {sheet && (
              <div className={styles.sheet}>
                <p className={styles.sheetTitle}>Not feeling this one?</p>
                <span className={`${styles.sheetRow} ${press === 'restyle' ? styles.pressedRow : ''}`}>Keep some pieces, restyle the rest ›</span>
                <span className={styles.sheetRow}>Skip this outfit entirely ›</span>
                <span className={`${styles.sheetRow} ${styles.muted}`}>I&apos;m done packing</span>
              </div>
            )}

            {keep && (
              <div className={styles.modalWrap}>
                <div className={styles.modal}>
                  <p className={styles.modalTitle}>Which pieces are you keeping?</p>
                  <p className={styles.sub}>Select the items you want to build around.</p>
                  <div className={styles.keepGrid}>
                    {DAY2.map((p) => (
                      <span key={p.id} className={`${styles.keepCard} ${keep.includes(p.id) ? styles.keepOn : ''}`}>
                        <img src={p.image} alt="" />
                        {keep.includes(p.id) && <span className={styles.check}>✓</span>}
                      </span>
                    ))}
                  </div>
                  <span className={`${styles.addBtn} ${styles.modalBtn} ${press === 'restyleWith' ? styles.pressed : ''}`}>
                    Restyle with {keep.length} piece{keep.length === 1 ? '' : 's'}
                  </span>
                </div>
              </div>
            )}
          </div>
        )}

        {/* ── Packed ────────────────────────────────── */}
        {scene === 'done' && (
          <div className={styles.done}>
            <p className={styles.label}>Your bag is packed</p>
            <p className={styles.doneTitle}>2 looks selected.</p>
            <p className={styles.doneNote}>Your black coat does double duty: over the gown on the way home, and with jeans for brunch.</p>
            <p className={styles.sub}>8 items · {CLOTHES_KG} kg packed</p>
            <div className={styles.doneBtns}>
              <span className={styles.passBtn}>Review Bag</span>
              <span className={`${styles.addBtn} ${press === 'start' ? styles.pressed : ''}`}>Start Packing</span>
            </div>
          </div>
        )}

        {/* ── Packing mode ──────────────────────────── */}
        {scene === 'pack' && (
          <div className={styles.pack}>
            <div className={styles.packTop}>
              <div>
                <p className={styles.back}>Gala night in NYC</p>
                <p className={styles.label}>Packing mode</p>
                <p className={styles.packCount}>{packed === PACKED.length ? 'You’re ready.' : <>{packed} / {PACKED.length} <small>packed</small></>}</p>
              </div>
              <div className={styles.weightPanel}>
                <p className={styles.label}>Total weight</p>
                <p className={styles.bigKg}>9.9 kg</p>
                <p className={styles.sub}>of 10 kg allowed · 0.1 kg to spare</p>
                <span className={styles.meter}><span style={{ width: '99%' }} /></span>
                <p className={styles.breakRow}><span>Clothes</span><span>{CLOTHES_KG} kg</span></p>
                <p className={styles.breakRow}><span>Other items</span><span>4 kg</span></p>
                <p className={styles.breakRow}><span>The bag itself</span><span>2 kg</span></p>
              </div>
            </div>
            <div className={styles.checklist} ref={checklistRef}>
              {PACKED.map((p, i) => (
                <div key={p.id} className={`${styles.checkRow} ${i < packed ? styles.checked : ''}`}>
                  <span className={styles.box}>{i < packed ? '✓' : ''}</span>
                  <span className={styles.checkThumb}><img src={p.image} alt="" /></span>
                  <span className={styles.checkName}>{p.name}<small>{i < DAY1.length ? 'Gala night' : 'Brunch, flight home'}</small></span>
                  <span className={styles.checkKg}>{p.kg} kg</span>
                </div>
              ))}
              <div className={`${styles.checkRow} ${styles.reservedItem}`}>
                <span className={styles.boxEmpty} />
                <span className={styles.checkName}>{RESERVED}<small>Other items</small></span>
                <span className={styles.checkKg}>4 kg</span>
              </div>
            </div>
          </div>
        )}

        {/* ── The trip at a glance ──────────────────── */}
        {scene === 'trip' && (
          <div className={styles.trip}>
            <div className={styles.tripTop}>
              <div>
                <p className={styles.label}>Trip · 2 days</p>
                <p className={styles.tripCity}>New York</p>
              </div>
              <div className={styles.tripChips}>
                <span>Nov 14 to 15</span>
                <span>Carry-on · 10 kg</span>
              </div>
            </div>
            <div className={styles.tripSteps}>
              <span>✓ Itinerary read</span>
              <span>✓ Forecast checked</span>
              <span>✓ Outfits planned</span>
            </div>
            <div className={styles.tripDays}>
              {TRIP_DAYS.map((d) => (
                <div key={d.day} className={styles.tripDay}>
                  <span className={styles.tripLook}><img src={d.look} alt="" /></span>
                  <p className={styles.tripDayName}>{d.day}</p>
                  <p className={styles.tripWeather}>{d.weather}</p>
                  <p className={styles.tripWhy}>{d.why}</p>
                </div>
              ))}
            </div>
            <div className={styles.tripBag}>
              <span>Carry-on</span>
              <span className={styles.meter}><span style={{ width: '99%' }} /></span>
            </div>
            <p className={styles.tripWeight}>9.9 kg of 10 kg. <em>No overweight fees at the airport.</em></p>
            <div className={styles.tripChipsRow}>
              <span>4 kg kept for makeup, toiletries, nightwear, underwear</span>
              <span>Gown laid flat on top</span>
              <span>Roll 4</span>
            </div>
          </div>
        )}
      </div>
      <HomeBar />
      </PhoneFrame>
    </div>
  )
}

function Field({ label, value, placeholder }) {
  return (
    <div className={styles.field}>
      <p className={styles.label}>{label}</p>
      <p className={`${styles.input} ${value ? styles.filled : ''}`}>{value || placeholder}</p>
    </div>
  )
}
