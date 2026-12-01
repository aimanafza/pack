import { useEffect, useState } from 'react'
import styles from './PhoneFrame.module.css'

// The iPhone the landing demos play on. `wide` opens it flat as a foldable, two
// screens wide, for desktop. The chrome (island, status bar, home bar) follows iOS;
// what's on screen is up to the demo.
export default function PhoneFrame({ wide = false, children }) {
  return (
    <div className={`${styles.phone} ${wide ? styles.wide : ''}`} aria-hidden="true">
      <div className={styles.screen}>
        <span className={styles.island} />
        {children}
      </div>
    </div>
  )
}

// Time on the left (apps show it; the lock screen doesn't), signal, wifi, battery
// on the right. `inFlow` sits it in the screen's layout instead of over it.
export function StatusBar({ time = '', inFlow = false }) {
  return (
    <div className={`${styles.statusBar} ${inFlow ? styles.inFlow : ''}`}>
      <span>{time}</span>
      <span className={styles.statusIcons}>
        <svg width="14" height="9" viewBox="0 0 17 11"><rect x="0" y="7" width="3" height="4" rx="0.8" /><rect x="4.5" y="5" width="3" height="6" rx="0.8" /><rect x="9" y="2.5" width="3" height="8.5" rx="0.8" /><rect x="13.5" y="0" width="3" height="11" rx="0.8" /></svg>
        <svg width="12" height="9" viewBox="0 0 15 11"><path d="M7.5 2.2c2.2 0 4.2.8 5.7 2.2l1.1-1.2A9.9 9.9 0 0 0 7.5.5 9.9 9.9 0 0 0 .7 3.2l1.1 1.2a8.2 8.2 0 0 1 5.7-2.2Zm0 3.3c1.3 0 2.5.5 3.4 1.3L12 5.6a6.6 6.6 0 0 0-9 0l1.1 1.2c.9-.8 2.1-1.3 3.4-1.3Zm0 3.3c.5 0 .9.2 1.2.5L7.5 10.6 6.3 9.3c.3-.3.7-.5 1.2-.5Z" /></svg>
        <svg width="21" height="10" viewBox="0 0 25 12"><rect x="0.5" y="0.5" width="21" height="11" rx="3.2" fill="none" stroke="currentColor" opacity="0.4" /><rect x="2" y="2" width="16" height="8" rx="2" /><path d="M23 4v4c.8-.3 1.3-1.1 1.3-2s-.5-1.7-1.3-2Z" opacity="0.45" /></svg>
      </span>
    </div>
  )
}

// The bar along the bottom: cream over a wallpaper, ink over an app
export function HomeBar({ light = false }) {
  return <span className={`${styles.homeBar} ${light ? styles.homeBarLight : ''}`} />
}

// The app's own phone navigation (components/layout/BottomNav), with one tab on
const NAV = [
  { label: 'Home', d: <><rect x="1" y="1" width="6" height="6" rx="1" /><rect x="9" y="1" width="6" height="6" rx="1" /><rect x="1" y="9" width="6" height="6" rx="1" /><rect x="9" y="9" width="6" height="6" rx="1" /></> },
  { label: 'Wardrobe', d: <><path d="M8 3V2a1 1 0 0 0-2 0v1L1 7h14L9 3Z" strokeLinejoin="round" /><path d="M2 7v7h12V7" /></> },
  { label: 'Plan', d: <><rect x="2" y="3" width="12" height="11" rx="1.5" /><path d="M5 1v3M11 1v3M2 7h12" strokeLinecap="round" /><circle cx="8" cy="11" r="1.2" fill="currentColor" stroke="none" /></> },
  { label: 'Shop', d: <><path d="M3 5h10l-.8 9H3.8L3 5Z" strokeLinejoin="round" /><path d="M5.5 5V4a2.5 2.5 0 0 1 5 0v1" strokeLinecap="round" /></> },
  { label: 'Profile', d: <><circle cx="8" cy="5.5" r="2.5" /><path d="M2 14c0-3.314 2.686-5 6-5s6 1.686 6 5" strokeLinecap="round" /></> },
]

export function AppNav({ active }) {
  return (
    <nav className={styles.nav}>
      {NAV.map((n) => (
        <span key={n.label} className={n.label === active ? styles.navOn : undefined}>
          <svg width="17" height="17" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5">{n.d}</svg>
          {n.label}
        </span>
      ))}
    </nav>
  )
}

// Desktop widths get the foldable
export function useWide() {
  const query = '(min-width: 768px)'
  const [wide, setWide] = useState(() => typeof window !== 'undefined' && !!window.matchMedia?.(query).matches)
  useEffect(() => {
    const mq = window.matchMedia?.(query)
    if (!mq) return undefined
    const sync = () => setWide(mq.matches)
    mq.addEventListener('change', sync)
    return () => mq.removeEventListener('change', sync)
  }, [])
  return wide
}
