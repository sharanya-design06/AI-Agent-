import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import AuthCard from '../../components/AuthCard'
import { useApp } from '../../store'

const RECOVERY = ['K7XP-29QD', 'M3NF-81RW', 'T6JH-47LC', 'B9VZ-05SK', 'D2GY-63UA']

/** Shared by /2fa/setup (enrol) and /2fa (entry at login). */
export default function TwoFactor({ setup = false }: { setup?: boolean }) {
  const { role } = useApp()
  const nav = useNavigate()
  const [code, setCode] = useState('')
  const [error, setError] = useState('')
  const [useRecovery, setUseRecovery] = useState(false)
  const [showCodes, setShowCodes] = useState(false)
  const dest = role === 'admin' ? '/admin' : '/counsellor'

  const confirm = () => {
    const ok = useRecovery ? /^[A-Z0-9]{4}-[A-Z0-9]{4}$/i.test(code) : /^\d{6}$/.test(code)
    if (!ok) {
      setError(
        useRecovery
          ? 'Enter one recovery code like K7XP-29QD.'
          : 'Enter the 6-digit code from your authenticator app.',
      )
      return
    }
    if (setup) setShowCodes(true)
    else nav(dest)
  }

  if (showCodes) {
    return (
      <AuthCard
        title="Save your recovery codes"
        subtitle="Shown once. Each code works one time if you lose your authenticator."
        action="encourage"
      >
        <ul className="grid grid-cols-2 gap-2 rounded-2xl bg-maxi-50 p-4 font-mono text-sm font-bold text-maxi-900">
          {RECOVERY.map((c) => (
            <li key={c}>{c}</li>
          ))}
        </ul>
        <button
          className="btn-secondary mt-4 w-full"
          onClick={() => navigator.clipboard?.writeText(RECOVERY.join('\n'))}
        >
          Copy codes
        </button>
        <button className="btn-primary mt-2 w-full" onClick={() => nav(dest)}>
          I saved them — continue
        </button>
      </AuthCard>
    )
  }

  return (
    <AuthCard
      title={setup ? 'Set up two-factor authentication' : 'Two-factor check'}
      subtitle={
        setup
          ? 'Required for counsellor and admin accounts.'
          : 'Enter the code from your authenticator app.'
      }
      action="idle"
    >
      {setup && (
        <div className="mb-5 rounded-2xl bg-maxi-50 p-4 text-center">
          {/* mock QR */}
          <svg
            viewBox="0 0 29 29"
            className="mx-auto size-36 rounded-lg bg-white p-2"
            aria-label="QR code to scan with an authenticator app"
          >
            {Array.from({ length: 29 * 29 }, (_, i) => {
              const x = i % 29,
                y = Math.floor(i / 29)
              const on =
                (x * 7 + y * 13 + ((x * y) % 5)) % 3 === 0 ||
                (x < 7 && y < 7) ||
                (x > 21 && y < 7) ||
                (x < 7 && y > 21)
              return on ? <rect key={i} x={x} y={y} width="1" height="1" fill="#2d2a3e" /> : null
            })}
          </svg>
          <p className="mt-2 text-xs text-ink/60">Can’t scan? Enter the key manually:</p>
          <p className="font-mono text-sm font-bold text-maxi-900">JBSW Y3DP EHPK 3PXP</p>
        </div>
      )}

      <label htmlFor="totp" className="label">
        {useRecovery ? 'Recovery code' : '6-digit code'}
      </label>
      <input
        id="totp"
        inputMode={useRecovery ? 'text' : 'numeric'}
        maxLength={useRecovery ? 9 : 6}
        className={`field text-center font-mono text-2xl tracking-[.4em] ${error ? '!border-crisis-500' : ''}`}
        value={code}
        onChange={(e) => {
          setCode(e.target.value)
          setError('')
        }}
        onKeyDown={(e) => e.key === 'Enter' && confirm()}
        aria-describedby={error ? 'totp-err' : undefined}
      />
      {error && (
        <p id="totp-err" aria-live="polite" className="mt-2 text-sm font-bold text-crisis-700">
          {error}
        </p>
      )}

      <button className="btn-primary mt-4 w-full" onClick={confirm}>
        Confirm
      </button>
      {!setup && (
        <button
          className="btn-ghost mt-2 w-full"
          onClick={() => {
            setUseRecovery((r) => !r)
            setCode('')
            setError('')
          }}
        >
          {useRecovery ? 'Use authenticator code instead' : 'Use a recovery code'}
        </button>
      )}
      <p className="mt-3 text-center text-xs text-ink/50">
        5 wrong codes lock the account for 15 minutes.
      </p>
    </AuthCard>
  )
}
