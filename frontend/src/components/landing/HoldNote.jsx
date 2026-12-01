import styles from './HoldNote.module.css'

// Under a demo on phones, while the page is held for its first play: a thin line
// that fills over roughly how long the demo runs, so nobody thinks the page froze
export default function HoldNote({ holding, played, duration }) {
  if (played) return null
  return (
    <div className={`${styles.note} ${holding ? styles.on : ''}`} aria-hidden="true">
      <span className={styles.track}>
        <span className={styles.fill} style={{ animationDuration: `${duration}ms` }} />
      </span>
      <span className={styles.text}>Watch it once, then keep scrolling</span>
    </div>
  )
}
