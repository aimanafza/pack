import { useEffect, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import api from '../utils/api.js'
import useStore from '../store/index.js'
import SiteNav from '../components/site/SiteNav.jsx'
import SiteFooter from '../components/site/SiteFooter.jsx'
import PasswordFields from '../components/auth/PasswordFields.jsx'
import { passwordPasses } from '../utils/passwordRules.js'
import styles from './RegisterPage.module.css'

// People from the landing page's waitlist, seen from above, walking past the form.
// x and y are percentages of the picture panel; `phone` marks the three kept on
// small screens, where the panel becomes a short band above the form (`phone` is
// how far across, `phoneY` how far down the band, so they don't stand in a line).
const PEOPLE = [
  { name: '01_dog_walker_a', x: 6, y: 4, phone: 4, phoneY: 0 },
  { name: '16_student', x: 56, y: 1 },
  { name: '04_carry_on', x: 76, y: 22, phone: 70, phoneY: 10 },
  { name: '11_flowers', x: 24, y: 33, flip: true },
  { name: '19_jogger', x: 60, y: 47 },
  { name: '08_couple', x: 10, y: 66, phone: 38, phoneY: 30 },
  { name: '15_wheelchair', x: 64, y: 75 },
]

export default function RegisterPage() {
  const [searchParams] = useSearchParams()
  const navigate = useNavigate()
  const { setUser, setToken } = useStore()

  const token = searchParams.get('token')

  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  // The invited email comes from the invite itself, so it's filled in and can't be mistyped
  const [invitedEmail, setInvitedEmail] = useState('')
  // Set when the link can't be used: 'used' sends them to sign in, anything else
  // to the home page, where entering their email sends a fresh invite if it expired
  const [deadInvite, setDeadInvite] = useState('')

  useEffect(() => {
    // No token in the address: the link is broken or wasn't issued
    if (!token) {
      navigate('/', { replace: true })
      return
    }
    api.get(`/api/v1/auth/invite/${encodeURIComponent(token)}`)
      .then(({ data }) => {
        setInvitedEmail(data.data.email)
        setEmail(data.data.email)
      })
      .catch((err) => {
        const status = err.response?.status
        if ([404, 409, 410].includes(status)) {
          setError(err.response.data.detail)
          setDeadInvite(status === 409 ? 'used' : 'expired')
        }
      })
  }, [token, navigate])

  const ready = name.trim() && email.trim() && passwordPasses(password) && confirm === password

  async function handleSubmit(e) {
    e.preventDefault()
    if (!ready) return
    setLoading(true)
    setError('')
    try {
      const { data } = await api.post('/api/v1/auth/register', {
        name: name.trim(),
        email: email.trim(),
        password,
        invite_token: token,
      })
      setToken(data.data.token)
      setUser(data.data.user)
      navigate('/onboarding')
    } catch (err) {
      const detail = err.response?.data?.detail
      setError(Array.isArray(detail) ? 'Check your details and try again.' : detail || 'Something went wrong. Try again in a moment.')
    } finally {
      setLoading(false)
    }
  }

  if (!token) return null

  return (
    <div className={styles.page}>
      <SiteNav />

      <div className={styles.layout}>
        <main className={styles.main}>
          <p className={styles.label}>You&apos;re invited</p>
          {deadInvite ? (
            // The link can't create an account, so show the way forward instead of a form
            <>
              <h1 className={styles.headline}>
                {deadInvite === 'used' ? 'You already have an account.' : 'This invite has run out.'}
              </h1>
              <p className={styles.subhead} role="alert">{error}</p>
              <button
                type="button"
                className={styles.nextStepBtn}
                onClick={() => navigate(deadInvite === 'used' ? '/auth' : '/')}
              >
                {deadInvite === 'used' ? 'Sign in' : 'Get a new invite'}
              </button>
            </>
          ) : (
          <>
          <h1 className={styles.headline}>Create your account.</h1>
          <p className={styles.subhead}>A few details, and your wardrobe gets its stylist.</p>

          <form className={styles.form} onSubmit={handleSubmit} noValidate>
            <div className={styles.field}>
              <label className={styles.fieldLabel} htmlFor="name">Name</label>
              <input
                id="name"
                type="text"
                required
                autoComplete="name"
                placeholder="Your name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className={styles.input}
                disabled={loading}
              />
            </div>

            <div className={styles.field}>
              <label className={styles.fieldLabel} htmlFor="email">Email</label>
              <input
                id="email"
                type="email"
                required
                autoComplete="email"
                placeholder="your@email.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className={styles.input}
                disabled={loading}
                readOnly={!!invitedEmail}
                aria-describedby="email-hint"
              />
              <p id="email-hint" className={styles.hint}>
                {invitedEmail ? 'The email your invite was sent to.' : 'Use the email your invite was sent to.'}
              </p>
            </div>

            <PasswordFields
              idPrefix="register"
              password={password}
              confirm={confirm}
              onPassword={setPassword}
              onConfirm={setConfirm}
              disabled={loading}
              fieldClassName={styles.field}
              labelClassName={styles.fieldLabel}
              inputClassName={styles.input}
            />

            {error && <p className={styles.error} role="alert">{error}</p>}

            <button type="submit" className={styles.submitBtn} disabled={loading || !ready}>
              {loading ? 'Creating your account...' : 'Create account'}
            </button>

            <p className={styles.agree}>
              {/* New tab, so nothing typed in this form is lost */}
              By creating an account you agree to the{' '}
              <a href="/terms" target="_blank" rel="noopener noreferrer">
                Terms<span className={styles.srOnly}> (opens in a new tab)</span>
              </a>{' '}
              and how we handle your data in{' '}
              <a href="/privacy" target="_blank" rel="noopener noreferrer">
                Privacy<span className={styles.srOnly}> (opens in a new tab)</span>
              </a>.
            </p>
          </form>
          </>
          )}
        </main>

        <div className={styles.scene} aria-hidden="true">
          {PEOPLE.map((p) => (
            <img
              key={p.name}
              src={`/landing/cast/${p.name}.webp`}
              alt=""
              decoding="async"
              className={`${styles.person} ${p.flip ? styles.flip : ''} ${p.phone == null ? styles.phoneHidden : ''}`}
              // Positions come from the list above, so they are the one dynamic value here
              style={{ '--x': `${p.x}%`, '--y': `${p.y}%`, '--px': `${p.phone ?? 0}%`, '--py': `${p.phoneY ?? 0}px` }}
            />
          ))}
        </div>
      </div>

      <SiteFooter />
    </div>
  )
}
