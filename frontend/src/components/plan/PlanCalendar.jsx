import Chevron from '../ui/Chevron.jsx'
import styles from './PlanCalendar.module.css'

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']

// A month at a glance: the date in each corner and the day's look as small cut-outs.
// Every day opens into its full plan.
export default function PlanCalendar({
  monthLabel, days, canGoBack, canGoForward, onPrev, onNext, onOpenDay,
}) {
  return (
    <div className={styles.calendar}>
      <div className={styles.monthRow}>
        <button type="button" className={styles.monthBtn} onClick={onPrev} disabled={!canGoBack} aria-label="Previous month">
          <Chevron direction="left" size={16} />
        </button>
        <h2 className={styles.month}>{monthLabel}</h2>
        <button type="button" className={styles.monthBtn} onClick={onNext} disabled={!canGoForward} aria-label="Next month">
          <Chevron direction="right" size={16} />
        </button>
      </div>

      <div className={styles.weekdays} aria-hidden="true">
        {WEEKDAYS.map((d) => <span key={d}>{d}</span>)}
      </div>

      <div className={styles.grid} role="grid" aria-label={monthLabel}>
        {days.map((day) => (
          <button
            key={day.iso}
            type="button"
            role="gridcell"
            className={[
              styles.cell,
              day.inMonth ? '' : styles.outside,
              day.isPast ? styles.past : '',
              day.isToday ? styles.today : '',
            ].join(' ')}
            onClick={() => onOpenDay(day.iso)}
            disabled={!day.inMonth}
            aria-label={`${day.longLabel}${day.trip ? `, ${day.trip.destination}` : ''}${day.thumbs.length ? ', look planned' : ''}`}
          >
            <span className={styles.num}>{day.date}</span>
            {day.weather && (
              <span
                className={styles.weather}
                title={day.weatherTypical ? 'Typical weather for this date' : undefined}
              >
                {day.weather}
              </span>
            )}

            {day.thumbs.length > 0 ? (
              <span className={styles.thumbs}>
                {day.thumbs.map((t) => <img key={t.id} src={t.image_url} alt="" className={styles.thumb} loading="lazy" />)}
              </span>
            ) : day.plannable && (
              <span className={styles.plan}>{day.planning ? 'Styling...' : 'Plan +'}</span>
            )}

            {day.trip && <span className={styles.trip}>{day.trip.destination}</span>}
          </button>
        ))}
      </div>
    </div>
  )
}
