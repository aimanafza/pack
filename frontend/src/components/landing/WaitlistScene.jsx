import styles from './WaitlistScene.module.css'

const CAST = (name) => `/landing/cast/${name}.webp`

// The people around the waitlist, seen from above on a white floor.
//
// Desktop and tablet: each person sits in the strip beside the text column.
// `side` picks the strip, `x` is how far across it (0 = the outer margin, 1 = next
// to the text) and `y` is how far down the section, so the arrangement stretches with
// every window size and never covers the headline or the form. `y` runs from 0
// (top edge) to 100 (bottom edge) of the room left once the person's own height is
// taken off. Everyone stays inside a margin, so no one touches an edge.
// `c` places someone in the band above or below the text instead: `dx` runs from
// -1 (left end of the text column) to 1 (right end), so the row fits any width.
// `wide` people only appear when the window is wide enough for a third column;
// below that, `xn` (if set) moves someone to make two even columns instead.
//
// Phones: there are no side strips, so `phone` places a person in the band above
// (`top`) or below (`bottom`) the text: `px` across the screen as a percentage,
// `py` how far down that band (0 to 1).
// People without `phone` are left out on small screens so nobody overlaps.
//
// `flip` mirrors someone so they walk the other way. Later these stills become
// looping walks that cross the section along the same headings.
const PEOPLE = [
  // Left of the text: three loose, staggered columns, like a street-casting sheet
  { name: '01_dog_walker_a', side: 'l', x: 0.04, y: 0, phone: { band: 'top', px: 26, py: 0 } },
  { name: '03_rushing_to_work', side: 'l', x: 0, y: 50, phone: { band: 'bottom', px: 74, py: 0 } },
  { name: '09_on_the_phone', side: 'l', x: 0.08, y: 100 },
  { name: '11_flowers', side: 'l', x: 0.5, xn: 1, y: 24, flip: true, phone: { band: 'top', px: 30, py: 1 } },
  { name: '16_student', side: 'l', x: 0.94, y: 6, wide: true },
  { name: '19_jogger', side: 'l', x: 1, y: 58, wide: true },
  // Right of the text: the same rhythm, offset so the two sides don't mirror
  { name: '04_carry_on', side: 'r', x: 0.04, y: 2, phone: { band: 'top', px: 72, py: 0.5 } },
  { name: '08_couple', side: 'r', x: 0.08, y: 56, phone: { band: 'bottom', px: 28, py: 0.5 } },
  { name: '12_map', side: 'r', x: 0, y: 100 },
  { name: '02_dog_walker_b', side: 'r', x: 0.8, xn: 1, y: 24, flip: true },
  { name: '13_skateboard', side: 'r', x: 0.84, xn: 1, y: 79, flip: true },
  // Above the text
  { name: '10_coffee_run', side: 'c', dx: -0.7, y: 0 },
  { name: '14_running_late', side: 'c', dx: 0.02, y: 5 },
  { name: '18_grandfather', side: 'c', dx: 0.7, y: 1 },
  // Below the text
  { name: '15_wheelchair', side: 'c', dx: -0.45, y: 100, phone: { band: 'bottom', px: 70, py: 1 } },
  { name: '07_pram', side: 'c', dx: 0.42, y: 96 },
]

export default function WaitlistScene() {
  return (
    <div className={styles.scene} aria-hidden="true">
      {PEOPLE.map((p) => {
        const classes = [
          styles.person,
          styles[`side_${p.side}`],
          p.flip ? styles.flip : '',
          p.wide ? styles.wideOnly : '',
          p.phone ? styles[`phone_${p.phone.band}`] : styles.phoneHidden,
        ].join(' ')
        return (
          <img
            key={p.name}
            className={classes}
            src={CAST(p.name)}
            alt=""
            loading="lazy"
            decoding="async"
            // Positions come from the data above, so they are the one dynamic value here
            style={{
              '--x': p.x ?? 0,
              '--xn': p.xn ?? p.x ?? 0,
              '--t': p.y / 100,
              '--dx': p.dx ?? 0,
              '--px': `${p.phone?.px ?? 50}%`,
              '--pt': p.phone?.py ?? 0.5,
              zIndex: Math.round(p.y),
            }}
          />
        )
      })}
    </div>
  )
}
