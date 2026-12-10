import styles from './PhotoGuide.module.css'

// What a good wardrobe photo looks like, next to one that won't read well. Shown
// wherever people choose photos of their clothes.
export default function PhotoGuide({ compact = false }) {
  return (
    <div className={`${styles.guide} ${compact ? styles.compact : ''}`}>
      <figure className={styles.example}>
        <div className={styles.frame}>
          <img src="/guide/photo_good.webp" alt="A striped shirt laid flat on a plain floor, all of it in the photo" />
          <span className={`${styles.badge} ${styles.badgeGood}`} aria-hidden="true">✓</span>
        </div>
        <figcaption>
          <strong>Like this.</strong> One piece, laid flat or on a hanger, on a plain background in
          daylight, with all of it in the photo.
        </figcaption>
      </figure>
      <figure className={styles.example}>
        <div className={styles.frame}>
          <img src="/guide/photo_bad.webp" alt="The same shirt crumpled on a patterned bed with other clothes, in dim light" />
          <span className={`${styles.badge} ${styles.badgeBad}`} aria-hidden="true">×</span>
        </div>
        <figcaption>
          <strong>Not like this.</strong> Crumpled, mixed in with other clothes, in dim light or cut
          off at the edge.
        </figcaption>
      </figure>
    </div>
  )
}
