import { useState, useEffect } from 'react'
import { motion } from 'framer-motion'
import { useNavigate } from 'react-router-dom'
import api from '../../utils/api'
import { getLocation } from '../../utils/location.js'
import OutfitCollage from './OutfitCollage'
import styles from './TodayCard.module.css'
import ForwardLink from '../ui/ForwardLink.jsx'

function formatToday() {
  return new Date().toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  })
}

export default function TodayCard({ todayLook, onStyleMe }) {
  const [weather, setWeather] = useState(null)
  const navigate = useNavigate()

  useEffect(() => {
    if (todayLook?.weather_summary) return
    // Only when location is already shared: the card shouldn't interrupt anyone
    getLocation({ explain: false }).then(async (loc) => {
      if (!loc) return
      try {
        const res = await api.get('/api/v1/weather/current', { params: { lat: loc.lat, lon: loc.lon } })
        setWeather(res.data.data?.summary || null)
      } catch { /* the card works without weather */ }
    })
  }, [todayLook])

  const hasChosen = todayLook?.status === 'chosen' && todayLook.chosen_outfit_index != null
  const isGenerated = todayLook?.status === 'generated'

  if (hasChosen) {
    const outfit = todayLook.generated_outfits?.[todayLook.chosen_outfit_index]
    return (
      // The whole card opens today's look; "Change look" stays the keyboard route
      <motion.div
        className={styles.card}
        onClick={() => navigate('/plan')}
        whileHover={{ scale: 1.01, borderColor: 'var(--color-border-medium)' }}
        transition={{ duration: 0.2 }}
      >
        <div className={styles.tagRow}>
          {todayLook.occasion && (
            <span className={styles.pill}>{todayLook.occasion.replace(/_/g, ' ')}</span>
          )}
          {todayLook.vibe && (
            <span className={styles.pill}>{todayLook.vibe.replace(/_/g, ' ')}</span>
          )}
        </div>
        <div className={styles.collageArea}>
          <OutfitCollage
            imageUrls={outfit?.item_image_urls || []}
            size="md"
          />
        </div>
        <div className={styles.bottom}>
          {outfit?.claude_note && (
            <p className={styles.claudeNote}>{outfit.claude_note}</p>
          )}
          <ForwardLink to="/plan" className={styles.changeLink}>Change look</ForwardLink>
        </div>
      </motion.div>
    )
  }

  return (
    // Only the button opens the look, so the card itself shows no hand on hover
    <motion.div
      className={`${styles.card} ${styles.cardStatic}`}
      transition={{ duration: 0.2 }}
    >
      <div className={styles.topMeta}>
        <span className={styles.metaDate}>{formatToday()}</span>
        {(todayLook?.weather_summary || weather) && (
          <span className={styles.metaWeather}>
            {todayLook?.weather_summary || weather}
          </span>
        )}
      </div>
      <div className={styles.center}>
        {isGenerated ? (
          <>
            <p className={styles.prompt}>Your outfit for today is ready.</p>
            <p className={styles.ready}>Styled from your wardrobe for today&apos;s weather.</p>
          </>
        ) : (
          <>
            <p className={styles.prompt}>What are you wearing today?</p>
            <p className={styles.ready}>Your stylist is ready.</p>
          </>
        )}
      </div>
      <div className={styles.ctaRow}>
        <button
          type="button"
          className={styles.ctaBtn}
          onClick={onStyleMe}
        >
          {isGenerated ? 'Click to view' : 'Style me today'}
        </button>
      </div>
    </motion.div>
  )
}
