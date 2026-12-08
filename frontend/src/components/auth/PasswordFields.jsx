import { useState } from 'react'
import { PASSWORD_MAX, PASSWORD_RULES, passwordStrength } from '../../utils/passwordRules.js'
import styles from './PasswordFields.module.css'

// A new password and its confirmation, with the rules ticking off as you type.
// The parent owns the values and passes its own input/label classes so the fields
// match the form they sit in.
export default function PasswordFields({
  idPrefix = 'pw',
  password,
  confirm,
  onPassword,
  onConfirm,
  disabled = false,
  label = 'Password',
  fieldClassName = '',
  labelClassName = '',
  inputClassName = '',
}) {
  const [shown, setShown] = useState(false)
  const strength = passwordStrength(password)
  const tooLong = password.length > PASSWORD_MAX
  const matches = confirm.length > 0 && confirm === password

  return (
    <>
      <div className={fieldClassName}>
        <label className={labelClassName} htmlFor={`${idPrefix}-new`}>{label}</label>
        <div className={styles.inputWrap}>
          <input
            id={`${idPrefix}-new`}
            type={shown ? 'text' : 'password'}
            required
            autoComplete="new-password"
            value={password}
            onChange={(e) => onPassword(e.target.value)}
            className={`${inputClassName} ${styles.withToggle}`}
            disabled={disabled}
            aria-describedby={`${idPrefix}-rules`}
          />
          <button
            type="button"
            className={styles.toggle}
            onClick={() => setShown((s) => !s)}
            aria-label={shown ? 'Hide password' : 'Show password'}
            aria-pressed={shown}
          >
            {shown ? 'Hide' : 'Show'}
          </button>
        </div>

        {/* Strength: four short bars that fill as the password gets stronger */}
        <div className={styles.strength} aria-live="polite">
          <div className={styles.bars} aria-hidden="true">
            {[1, 2, 3, 4].map((n) => (
              <span key={n} className={n <= strength.score ? styles.barOn : styles.bar} />
            ))}
          </div>
          <span className={styles.strengthLabel}>{strength.label}</span>
        </div>

        <ul id={`${idPrefix}-rules`} className={styles.rules}>
          {PASSWORD_RULES.map((rule) => {
            const ok = rule.test(password)
            return (
              <li key={rule.key} className={ok ? styles.ruleMet : styles.rule}>
                <span className={styles.tick} aria-hidden="true">{ok ? '✓' : ''}</span>
                {rule.label}
                <span className={styles.srOnly}>{ok ? ', done' : ', still needed'}</span>
              </li>
            )
          })}
          {tooLong && (
            <li className={styles.ruleWarn}>Keep it to {PASSWORD_MAX} characters or fewer</li>
          )}
        </ul>
      </div>

      <div className={fieldClassName}>
        <label className={labelClassName} htmlFor={`${idPrefix}-confirm`}>Confirm password</label>
        <input
          id={`${idPrefix}-confirm`}
          type={shown ? 'text' : 'password'}
          required
          autoComplete="new-password"
          value={confirm}
          onChange={(e) => onConfirm(e.target.value)}
          className={inputClassName}
          disabled={disabled}
          aria-describedby={`${idPrefix}-match`}
        />
        <p id={`${idPrefix}-match`} className={matches ? styles.matchOk : styles.match} aria-live="polite">
          {confirm.length === 0 ? '' : matches ? 'Passwords match' : 'Passwords don’t match yet'}
        </p>
      </div>
    </>
  )
}
