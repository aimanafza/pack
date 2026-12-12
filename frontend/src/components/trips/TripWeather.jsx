import styles from './TripWeather.module.css'

const DAY = new Intl.DateTimeFormat(undefined, { weekday: 'short', day: 'numeric', month: 'short' })

function label(iso) {
  // Read as a calendar date, not a UTC instant, so it doesn't shift a day
  const [y, m, d] = String(iso).split('-').map(Number)
  return DAY.format(new Date(y, m - 1, d))
}

// The weather for each day of a trip, as a row of small cards that scrolls sideways.
// Days more than about two weeks away show the same dates last year, marked as typical.
// `note` off when the page already explains estimated weather itself
export default function TripWeather({ days = [], place, loading = false, note = true }) {
  if (loading) {
    return <p className={styles.status} role="status">Checking the weather...</p>
  }
  if (!days.length) return null

  const typical = days.some((d) => d.source === 'typical')
  const forecast = days.some((d) => d.source !== 'typical')
  const where = place?.name ? ` in ${place.name}` : ''

  return (
    <div className={styles.weather}>
      <p className={styles.heading}>
        {forecast && typical
          ? `Weather${where}: forecast, then estimated for later dates`
          : typical
            ? `Estimated weather${where} for these dates`
            : `Forecast${where}`}
      </p>
      <ol className={styles.days}>
        {days.map((d) => (
          <li key={d.date} className={`${styles.day} ${d.source === 'typical' ? styles.typical : ''}`}>
            <span className={styles.date}>{label(d.date)}</span>
            <span className={styles.temps}>
              {d.high_c != null ? `${Math.round(d.high_c)}°` : '–'}
              <span className={styles.low}>{d.low_c != null ? ` / ${Math.round(d.low_c)}°` : ''}</span>
            </span>
            <span className={styles.condition}>{d.condition}</span>
            {d.rain_chance != null && d.rain_chance >= 30 && (
              <span className={styles.rain}>{d.rain_chance}% rain</span>
            )}
            {d.source === 'typical' && <span className={styles.estimate}>Estimate</span>}
          </li>
        ))}
      </ol>
      {typical && note && (
        <p className={styles.note}>
          Forecasts reach about two weeks ahead, so later days are an estimate from the same
          dates last year. PACK checks the real forecast again when it styles your trip.
        </p>
      )}
    </div>
  )
}
