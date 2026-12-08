import { NavLink } from 'react-router-dom'
import styles from './BottomNav.module.css'
import { profileTabPath, useRememberProfileTab } from '../../utils/tabMemory.js'

function IconDashboard() {
  return (
    <svg width="20" height="20" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5">
      <rect x="1" y="1" width="6" height="6" rx="1" />
      <rect x="9" y="1" width="6" height="6" rx="1" />
      <rect x="1" y="9" width="6" height="6" rx="1" />
      <rect x="9" y="9" width="6" height="6" rx="1" />
    </svg>
  )
}

function IconWardrobe() {
  return (
    <svg width="20" height="20" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5">
      <path d="M8 3V2a1 1 0 0 0-2 0v1L1 7h14L9 3Z" strokeLinejoin="round" />
      <path d="M2 7v7h12V7" />
    </svg>
  )
}

function IconShop() {
  return (
    <svg width="20" height="20" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5">
      <path d="M3 5h10l-.8 9H3.8L3 5Z" strokeLinejoin="round" />
      <path d="M5.5 5V4a2.5 2.5 0 0 1 5 0v1" strokeLinecap="round" />
    </svg>
  )
}

function IconProfile() {
  return (
    <svg width="20" height="20" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5">
      <circle cx="8" cy="5.5" r="2.5" />
      <path d="M2 14c0-3.314 2.686-5 6-5s6 1.686 6 5" strokeLinecap="round" />
    </svg>
  )
}

function IconPlan() {
  return (
    <svg width="20" height="20" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5">
      <rect x="2" y="3" width="12" height="11" rx="1.5" />
      <path d="M5 1v3M11 1v3M2 7h12" strokeLinecap="round" />
      <circle cx="8" cy="11" r="1.2" fill="currentColor" stroke="none" />
    </svg>
  )
}

const NAV_ITEMS = [
  { to: '/dashboard', label: 'Home',      Icon: IconDashboard },
  { to: '/wardrobe',  label: 'Wardrobe',  Icon: IconWardrobe },
  { to: '/plan',      label: 'Plan',      Icon: IconPlan },
  { to: '/shop',      label: 'Shop',      Icon: IconShop },
  { to: '/profile',   label: 'Profile',   Icon: IconProfile },
]

export default function BottomNav() {
  useRememberProfileTab()
  return (
    <nav className={styles.nav}>
      {NAV_ITEMS.map(({ to, label, Icon }) => (
        <NavLink
          key={to}
          to={to === '/profile' ? profileTabPath() : to}
          className={({ isActive }) =>
            `${styles.item} ${isActive ? styles.active : ''}`
          }
        >
          <span className={styles.icon}><Icon /></span>
          <span className={styles.label}>{label}</span>
        </NavLink>
      ))}
    </nav>
  )
}
