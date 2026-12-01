import { useEffect, useRef, useState } from 'react'
import { glide, prefersReducedMotion } from './film.js'
import PhoneFrame, { AppNav, HomeBar, StatusBar, useWide } from './PhoneFrame.jsx'
import styles from './DailyDemo.module.css'

// The Style your day tab as a short film on an iPhone (opened flat, two screens
// wide, on desktop; a regular iPhone on phones). A PACK notification lands
// on the lock screen, it opens into the app, and the day's look is already planned
// around the calendar and the weather: first on her, then each piece with its
// reason. Two mornings play one after the other, on repeat, while `active`, and
// `onPlayed` fires once both have played. Nothing in it is clickable.

const ITEM = (name) => `/landing/items/${name}.webp`

const STORIES = [
  {
    wallpaper: '/landing/walls/heels.webp',
    look: '/landing/looks/lisa_picnic.webp',
    day: 'Saturday 14 June',
    clock: '7:30',
    notice: 'Picnic with friends at 1, and dry by noon. Tap to see it.',
    message: 'Your calendar shows a picnic with your friends today. Here’s your outfit, planned.',
    chips: ['Picnic with friends · 1 pm', '19°C · Sunny after rain'],
    pieces: [
      { image: ITEM('cotton_dress'), name: 'Cotton dress', why: 'Light and easy for sitting on the grass.' },
      { image: ITEM('leather_boots'), name: 'Leather boots', why: 'Wear boots so you’re protected from last night’s rain puddles.' },
      { image: ITEM('daily_wear_bag'), name: 'Daily wear bag', why: 'Hands free to carry the basket.' },
      { image: ITEM('sunglasses'), name: 'Sunglasses', why: 'Full sun from noon onwards.' },
    ],
  },
  {
    wallpaper: '/landing/walls/collage.webp',
    look: '/landing/looks/lisa_gallery.webp',
    day: 'Thursday 19 June',
    clock: '7:45',
    notice: 'Gallery opening at 7, and 14°C by then. Tap to see it.',
    message: 'Your calendar shows a gallery opening tonight. Here’s your outfit, planned.',
    chips: ['Gallery opening · 7 pm', '14°C · Clear evening'],
    pieces: [
      { image: ITEM('red_cami'), name: 'Red ruched cami', why: 'Red reads as evening without trying too hard.' },
      { image: ITEM('brown_skirt'), name: 'Brown midi skirt', why: 'Brown grounds the red and keeps it relaxed.' },
      { image: ITEM('dalmatian_heels'), name: 'Dalmatian kitten heels', why: 'A low heel you can stand in all night.' },
      { image: ITEM('red_bag'), name: 'Burgundy shoulder bag', why: 'Picks up the red, with room for a scarf.' },
    ],
  },
]





export default function DailyDemo({ active = true, onPlayed }) {
  const bodyRef = useRef(null)
  const onPlayedRef = useRef(onPlayed)
  onPlayedRef.current = onPlayed
  // Desktop shows a foldable opened flat: the look on one half, the pieces on the other
  const wide = useWide()
  const wideRef = useRef(wide)
  wideRef.current = wide
  const [story, setStory] = useState(0)
  // lock: the lock screen; notified: notification showing; app: opened
  const [scene, setScene] = useState('lock')
  const [tapped, setTapped] = useState(false)
  const [shown, setShown] = useState(0) // pieces laid out so far
  const [wearing, setWearing] = useState(false)
  const [wearPressed, setWearPressed] = useState(false)

  useEffect(() => {
    if (prefersReducedMotion()) {
      setScene('app')
      setShown(STORIES[0].pieces.length)
      onPlayedRef.current?.()
      return undefined
    }
    if (!active) return undefined

    let alive = true
    const wait = (ms) => new Promise((r) => setTimeout(r, ms))
    async function loop() {
      let s = 0
      while (alive) {
        setStory(s); setScene('lock'); setTapped(false); setShown(0); setWearing(false)
        await wait(1100); if (!alive) return
        setScene('notified')
        await wait(2400); if (!alive) return
        setTapped(true)
        await wait(240); if (!alive) return
        setScene('app'); setTapped(false)
        await wait(60); if (!alive) return
        if (bodyRef.current) bodyRef.current.scrollTop = 0
        // The look on her first, then each piece and why: beside it on the wide
        // screen, scrolled down to on a phone
        await wait(2000); if (!alive) return
        const body = bodyRef.current
        const list = body?.querySelector('[data-demo="pieces"]')
        if (list && !wideRef.current) await glide(body, list.offsetTop - 12, 1100, () => alive)
        if (!alive) return
        for (let i = 1; i <= STORIES[s].pieces.length; i++) {
          setShown(i)
          await wait(900); if (!alive) return
        }
        if (!wideRef.current) await glide(bodyRef.current, bodyRef.current?.scrollHeight || 0, 700, () => alive)
        if (!alive) return
        await wait(1200); if (!alive) return
        setWearPressed(true)
        await wait(200); if (!alive) return
        setWearPressed(false); setWearing(true)
        await wait(2400); if (!alive) return
        // Back to the lock screen, and the next morning
        setScene('closing')
        await wait(500); if (!alive) return
        s = (s + 1) % STORIES.length
        if (s === 0) onPlayedRef.current?.()
      }
    }
    loop()
    return () => { alive = false }
  }, [active])

  const st = STORIES[story]
  const notified = scene === 'notified' || scene === 'app'
  const inApp = scene === 'app'

  return (
    <div
      className={`${styles.stage} ${wide ? styles.duo : ''}`}
      role="img"
      aria-label="An iPhone lock screen. A PACK notification arrives in the morning; opened, it says: Hey Lisa, your calendar shows a picnic with your friends today, here's your outfit, planned. Each piece comes with a reason, like: wear boots so you're protected from last night's rain puddles."
    >
      <PhoneFrame wide={wide}>

          {/* Lock screen */}
          <div className={`${styles.lock} ${inApp ? styles.lockBehind : ''}`}>
            {STORIES.map((x, i) => (
              <img key={x.wallpaper} src={x.wallpaper} alt="" className={`${styles.wallpaper} ${i === story ? styles.wallOn : ''}`} />
            ))}
            <StatusBar />
            <p className={styles.date}>{st.day}</p>
            <p className={styles.clock}>{st.clock}</p>

            <div className={`${styles.notice} ${notified ? styles.noticeIn : ''} ${tapped ? styles.noticeTapped : ''}`}>
              <span className={styles.appIcon}><img src="/landing/pack-mark-cream.png" alt="" /></span>
              <div className={styles.noticeText}>
                <p className={styles.noticeTop}><span>PACK</span><span>now</span></p>
                <p className={styles.noticeTitle}>Your outfit for today is ready</p>
                <p className={styles.noticeBody}>{st.notice}</p>
              </div>
            </div>

            <div className={styles.lockButtons}>
              <span className={styles.round}>
                <svg width="12" height="16" viewBox="0 0 12 16" fill="none" stroke="currentColor" strokeWidth="1.3"><path d="M2 1h8v3l-2 3v8H4V7L2 4V1Z" strokeLinejoin="round" /></svg>
              </span>
              <span className={styles.round}>
                <svg width="16" height="13" viewBox="0 0 16 13" fill="none" stroke="currentColor" strokeWidth="1.3"><path d="M1 3.5h3l1.3-2h5.4l1.3 2h3v8.5H1z" strokeLinejoin="round" /><circle cx="8" cy="7.5" r="2.6" /></svg>
              </span>
            </div>
            <HomeBar light />
          </div>

          {/* PACK, opened from the notification */}
          {inApp && (
            <div key={story} className={styles.app}>
              <StatusBar time={st.clock} inFlow />
              <div className={styles.appHead}>
                <img src="/landing/pack-mark-ink.png" alt="" />
                <span>Today</span>
              </div>
              <div className={styles.appBody} ref={bodyRef}>
                <div className={styles.col}>
                  <p className={styles.hey}>Hey Lisa,</p>
                  <p className={styles.message}>{st.message}</p>
                  <div className={styles.chips}>{st.chips.map((c) => <span key={c}>{c}</span>)}</div>
                  <div className={styles.look}><img src={st.look} alt="" /></div>
                </div>
                <div className={styles.col}>
                <p className={styles.piecesLabel}>Each piece, and why</p>
                <ul className={styles.pieces} data-demo="pieces">
                  {st.pieces.map((p, i) => (
                    <li key={p.name} className={i < shown ? styles.pieceIn : styles.pieceOut}>
                      <span className={styles.thumb}><img src={p.image} alt="" /></span>
                      <span className={styles.pieceText}>
                        <span className={styles.pieceName}>{p.name}</span>
                        <span className={styles.why}>{p.why}</span>
                      </span>
                    </li>
                  ))}
                </ul>
                <div className={`${styles.buttons} ${shown < st.pieces.length ? styles.buttonsWaiting : ''}`}>
                  <span className={`${styles.btnDark} ${wearPressed ? styles.pressed : ''}`}>
                    {wearing ? 'Wearing this today' : 'Wear this'}
                  </span>
                  {!wearing && <span className={styles.btn}>Show another</span>}
                </div>
                </div>
              </div>
              <AppNav active="Plan" />
              <HomeBar />
            </div>
          )}
      </PhoneFrame>
    </div>
  )
}
