import { useEffect, useRef, useState } from 'react'
import api from '../../utils/api.js'
import styles from './VoiceTripRecorder.module.css'

// Five minutes is plenty to describe a trip, and keeps the upload small
const MAX_SECONDS = 300
// How many readings the waveform keeps. It shows as many as fit across, so it always
// runs edge to edge: dots to start with, bars as the voice comes in on the right.
const HISTORY = 240
// One bar plus the gap after it, in px (see .bar and .wave in the CSS)
const BAR_STEP = 7
// How often the waveform takes a new reading of the voice, in ms
const SAMPLE_MS = 70

// The best format this browser can record in: webm in Chrome and Firefox, mp4 in Safari
function pickMimeType() {
  if (typeof MediaRecorder === 'undefined') return null
  return ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg'].find((t) => MediaRecorder.isTypeSupported?.(t)) || ''
}

function clock(seconds) {
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`
}

// The voice icon: a few bars of a waveform
function WaveIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true">
      {[[3, 8, 4], [7, 5, 10], [11, 2, 16], [15, 6, 8]].map(([x, y, h]) => (
        <rect key={x} x={x - 0.75} y={y} width="1.5" height={h} rx="0.75" fill="currentColor" />
      ))}
    </svg>
  )
}

// Describe the trip out loud. The recording goes to PACK, which turns it into the
// form: places and dates, the pieces you named, the ones you asked it to choose,
// and limits like "only one coat". `onResult` gets what PACK understood.
export default function VoiceTripRecorder({ onResult, onActiveChange, previousTranscript = '', compact = false }) {
  const [state, setState] = useState('idle') // idle | recording | listening
  const [seconds, setSeconds] = useState(0)
  const [levels, setLevels] = useState(() => Array(HISTORY).fill(0))
  const [fits, setFits] = useState(40)
  const waveRef = useRef(null)
  const [error, setError] = useState('')
  const recorderRef = useRef(null)
  const streamRef = useRef(null)
  const audioRef = useRef(null)
  const chunksRef = useRef([])
  const timersRef = useRef([])

  const supported = typeof window !== 'undefined' && !!navigator.mediaDevices?.getUserMedia && pickMimeType() !== null

  useEffect(() => () => stopEverything(), [])

  // How many bars fit across, kept up to date as the window resizes
  useEffect(() => {
    const el = waveRef.current
    if (!el || typeof ResizeObserver === 'undefined') return undefined
    const ro = new ResizeObserver(([entry]) => {
      setFits(Math.max(8, Math.floor((entry.contentRect.width + 4) / BAR_STEP)))
    })
    ro.observe(el)
    return () => ro.disconnect()
  }, [state])
  // The form gives the recorder the full width while it's recording or listening
  useEffect(() => { onActiveChange?.(state !== 'idle') }, [state]) // eslint-disable-line react-hooks/exhaustive-deps

  function stopEverything() {
    timersRef.current.forEach(clearInterval)
    timersRef.current = []
    streamRef.current?.getTracks().forEach((t) => t.stop())
    streamRef.current = null
    audioRef.current?.close?.().catch(() => {})
    audioRef.current = null
  }

  // Reads how loud the voice is, so the bars rise and fall as they speak
  function listenToLevels(stream) {
    const AudioContext = window.AudioContext || window.webkitAudioContext
    if (!AudioContext) return
    const context = new AudioContext()
    const analyser = context.createAnalyser()
    analyser.fftSize = 512
    context.createMediaStreamSource(stream).connect(analyser)
    audioRef.current = context
    const samples = new Uint8Array(analyser.fftSize)
    timersRef.current.push(setInterval(() => {
      analyser.getByteTimeDomainData(samples)
      let sum = 0
      for (const v of samples) sum += ((v - 128) / 128) ** 2
      const loudness = Math.min(1, Math.sqrt(sum / samples.length) * 5)
      setLevels((prev) => [...prev.slice(1), loudness])
    }, SAMPLE_MS))
  }

  async function start() {
    setError('')
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      streamRef.current = stream
      const mimeType = pickMimeType()
      const recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined)
      chunksRef.current = []
      recorder.ondataavailable = (e) => { if (e.data.size) chunksRef.current.push(e.data) }
      recorder.onstop = () => send(new Blob(chunksRef.current, { type: recorder.mimeType || 'audio/webm' }))
      recorderRef.current = recorder
      recorder.start()
      setLevels(Array(HISTORY).fill(0))
      listenToLevels(stream)
      let elapsed = 0
      setSeconds(0)
      setState('recording')
      timersRef.current.push(setInterval(() => {
        elapsed += 1
        setSeconds(elapsed)
        if (elapsed >= MAX_SECONDS) stop()
      }, 1000))
    } catch {
      stopEverything()
      setError('PACK needs your microphone for this. Allow it in your browser, then try again.')
    }
  }

  function stop() {
    if (recorderRef.current?.state === 'recording') recorderRef.current.stop()
    stopEverything()
  }

  async function send(blob) {
    setState('listening')
    try {
      const ext = blob.type.includes('mp4') ? 'm4a' : blob.type.includes('ogg') ? 'ogg' : 'webm'
      const fd = new FormData()
      fd.append('audio', blob, `trip.${ext}`)
      // A second recording continues the first, so PACK reads both together
      if (previousTranscript) fd.append('previous', previousTranscript)
      const { data } = await api.post('/api/v1/trips/read-voice', fd)
      onResult(data.data)
      setState('idle')
    } catch (err) {
      setError(err?.response?.data?.detail || "PACK couldn't hear that. Try again.")
      setState('idle')
    }
  }

  if (!supported) return null

  return (
    <div className={styles.recorder}>
      {state === 'idle' && !compact && (
        <button type="button" className={styles.tile} onClick={start}>
          <span className={styles.iconBtn} aria-hidden="true"><WaveIcon /></span>
          <span className={styles.hint}>Or describe it out loud</span>
        </button>
      )}

      {state === 'idle' && compact && (
        <button type="button" className={styles.inline} onClick={start}>
          <span className={`${styles.iconBtn} ${styles.iconBtnSmall}`} aria-hidden="true"><WaveIcon /></span>
          <span>Add more out loud</span>
        </button>
      )}

      {state === 'recording' && (
        <div className={styles.live}>
          <div ref={waveRef} className={styles.wave} role="img" aria-label="Recording your voice">
            {levels.slice(-fits).map((level, i) => (
              <span
                key={i}
                className={level < 0.06 ? styles.dot : styles.bar}
                // Each bar's height follows the voice, so it's the one dynamic value here
                style={level < 0.06 ? undefined : { height: `${Math.round(4 + level * 24)}px` }}
              />
            ))}
          </div>
          <span className={styles.time}>{clock(seconds)}</span>
          <button type="button" className={styles.done} onClick={stop}>Done</button>
        </div>
      )}

      {state === 'recording' && (
        <p className={styles.prompt}>
          Say where and when, what you&apos;re doing, and anything you want to bring or leave behind.
        </p>
      )}

      {state === 'listening' && (
        <p className={styles.listening} role="status">Listening and planning your trip...</p>
      )}

      {error && <p className={styles.error} role="alert">{error}</p>}
    </div>
  )
}
