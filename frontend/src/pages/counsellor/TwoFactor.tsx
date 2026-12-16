import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import QRCode from 'qrcode'
import { authApi } from '../../api/auth'
import { ApiRequestError } from '../../api/client'
import { errorMessage } from '../../api/errors'
import AuthCard from '../../components/AuthCard'
import { useApp } from '../../store'

/** Draws the QR code as plain SVG elements (SEC-04 forbids dangerouslySetInnerHTML). */
function QrCode({ value, label }: { value: string; label: string }) {
  const { modules } = QRCode.create(value, { errorCorrectionLevel: 'M' })
  const quiet = 2
  const size = modules.size + quiet * 2
  let path = ''
  for (let row = 0; row < modules.size; row++) {
    for (let col = 0; col < modules.size; col++) {
      if (modules.get(row, col)) path += `M${col + quiet} ${row + quiet}h1v1h-1z`
    }
  }
  return (
    <svg
      role="img"
      aria-label={label}
      viewBox={`0 0 ${size} ${size}`}
      className="mx-auto size-40 rounded-lg bg-white"
      shapeRendering="crispEdges"
    >
      <path d={path} fill="#2d2a3e" />
    </svg>
  )
}

function RecoveryCodes({ codes, onDone }: { codes: string[]; onDone: () => void }) {
  const { t } = useTranslation()

  const download = () => {
    const blob = new Blob([`Maxi recovery codes\n\n${codes.join('\n')}\n`], { type: 'text/plain' })
    const link = document.createElement('a')
    link.href = URL.createObjectURL(blob)
    link.download = 'maxi-recovery-codes.txt'
    link.click()
    URL.revokeObjectURL(link.href)
  }

  return (
    <AuthCard
      title={t('auth.twoFactor.codesTitle')}
      subtitle={t('auth.twoFactor.codesSubtitle')}
      action="encourage"
    >
      <ul className="grid grid-cols-2 gap-2 rounded-2xl bg-maxi-50 p-4 font-mono text-sm font-bold text-maxi-900">
        {codes.map((c) => (
          <li key={c}>{c}</li>
        ))}
      </ul>
      <div className="mt-4 grid grid-cols-2 gap-2">
        <button className="btn-secondary" onClick={download}>
          {t('auth.twoFactor.download')}
        </button>
        <button
          className="btn-secondary"
          onClick={() => void navigator.clipboard?.writeText(codes.join('\n'))}
        >
          {t('auth.twoFactor.copy')}
        </button>
      </div>
      <button className="btn-primary mt-2 w-full" onClick={onDone}>
        {t('auth.twoFactor.continue')}
      </button>
    </AuthCard>
  )
}

/** Shared by /2fa/setup (enrol) and /2fa (enter a code at login) — spec C-2. */
export default function TwoFactor({ setup = false }: { setup?: boolean }) {
  const { t } = useTranslation()
  const nav = useNavigate()
  const { refreshMe, set } = useApp()
  const [code, setCode] = useState('')
  const [error, setError] = useState('')
  const [useRecovery, setUseRecovery] = useState(false)
  const [enrolment, setEnrolment] = useState<{ secret: string; uri: string } | null>(null)
  const [codes, setCodes] = useState<string[] | null>(null)
  const [busy, setBusy] = useState(false)
  const started = useRef(false)

  const backToLogin = () => {
    set('mfa', null)
    nav('/login')
  }

  useEffect(() => {
    // Each call replaces the secret, so ask once (React StrictMode runs effects twice in dev).
    if (!setup || started.current) return
    started.current = true
    authApi
      .twoFactorSetup()
      .then((res) => setEnrolment({ secret: res.secret, uri: res.otpauth_uri }))
      .catch((err) => {
        if (err instanceof ApiRequestError && err.status === 401) backToLogin()
        else setError(errorMessage(err, t))
      })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [setup])

  const confirm = async () => {
    const value = code.trim()
    const valid = useRecovery
      ? /^[A-Za-z0-9]{4}-?[A-Za-z0-9]{4}$/.test(value)
      : /^\d{6}$/.test(value)
    if (!valid) {
      setError(useRecovery ? t('auth.twoFactor.invalidCode') : t('auth.twoFactor.invalidFormat'))
      return
    }
    setBusy(true)
    setError('')
    try {
      if (setup) {
        const result = await authApi.twoFactorConfirm(value)
        setCodes(result.recovery_codes) // the session exists now; show the codes once first
      } else {
        await authApi.login2fa(value)
        await refreshMe() // RequireMfa then sends the person to their dashboard
      }
    } catch (err) {
      if (err instanceof ApiRequestError && err.code === 'UNAUTHENTICATED') {
        backToLogin()
      } else if (err instanceof ApiRequestError && err.code === 'INVALID_CREDENTIALS') {
        setError(t('auth.twoFactor.invalidCode'))
      } else {
        setError(errorMessage(err, t))
      }
    } finally {
      setBusy(false)
    }
  }

  if (codes) return <RecoveryCodes codes={codes} onDone={() => void refreshMe()} />

  return (
    <AuthCard
      title={setup ? t('auth.twoFactor.setupTitle') : t('auth.twoFactor.verifyTitle')}
      subtitle={setup ? t('auth.twoFactor.setupSubtitle') : t('auth.twoFactor.verifySubtitle')}
      action="idle"
    >
      {setup &&
        (enrolment ? (
          <div className="mb-5 rounded-2xl bg-maxi-50 p-4 text-center">
            <QrCode value={enrolment.uri} label={t('auth.twoFactor.qrLabel')} />
            <p className="mt-2 text-xs text-ink/60">{t('auth.twoFactor.manualKey')}</p>
            <p className="font-mono text-sm font-bold break-all text-maxi-900">
              {enrolment.secret}
            </p>
          </div>
        ) : (
          !error && (
            <p role="status" className="mb-5 text-center text-sm text-ink/60">
              {t('auth.twoFactor.preparing')}
            </p>
          )
        ))}

      <label htmlFor="totp" className="label">
        {useRecovery ? t('auth.twoFactor.recoveryCode') : t('auth.twoFactor.code')}
      </label>
      <input
        id="totp"
        inputMode={useRecovery ? 'text' : 'numeric'}
        autoComplete="one-time-code"
        maxLength={useRecovery ? 9 : 6}
        className={`field text-center font-mono text-2xl tracking-[.4em] ${error ? '!border-crisis-500' : ''}`}
        value={code}
        onChange={(e) => {
          setCode(e.target.value)
          setError('')
        }}
        onKeyDown={(e) => e.key === 'Enter' && void confirm()}
        aria-describedby={error ? 'totp-err' : undefined}
      />
      {error && (
        <p id="totp-err" aria-live="polite" className="mt-2 text-sm font-bold text-crisis-700">
          {error}
        </p>
      )}

      <button className="btn-primary mt-4 w-full" onClick={() => void confirm()} disabled={busy}>
        {t('auth.twoFactor.confirm')}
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
          {useRecovery ? t('auth.twoFactor.useApp') : t('auth.twoFactor.useRecovery')}
        </button>
      )}
      <p className="mt-3 text-center text-xs text-ink/50">{t('auth.twoFactor.lockNote')}</p>
    </AuthCard>
  )
}
