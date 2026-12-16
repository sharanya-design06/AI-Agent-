import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Link, useLocation, useSearchParams } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { authApi } from '../../api/auth'
import { errorMessage } from '../../api/errors'
import AuthCard from '../../components/AuthCard'
import { Field } from '../../components/Field'

const COOLDOWN_SECONDS = 60

/** Resend form shared by the "check your email" and "link expired" states. */
function ResendVerification({ initialEmail }: { initialEmail: string }) {
  const { t } = useTranslation()
  const [email, setEmail] = useState(initialEmail)
  const [cooldown, setCooldown] = useState(0)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')

  useEffect(() => {
    if (cooldown <= 0) return
    const timer = setInterval(() => setCooldown((c) => c - 1), 1000)
    return () => clearInterval(timer)
  }, [cooldown])

  const resend = async (e: FormEvent) => {
    e.preventDefault()
    setError('')
    try {
      await authApi.resendVerification(email.trim().toLowerCase())
      setMessage(t('auth.verify.resent'))
      setCooldown(COOLDOWN_SECONDS)
    } catch (err) {
      setMessage('')
      setError(errorMessage(err, t))
    }
  }

  return (
    <form onSubmit={resend} noValidate className="space-y-3">
      {!initialEmail && (
        <Field
          label={t('common.email')}
          type="email"
          autoComplete="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
      )}
      {message && (
        <p
          aria-live="polite"
          className="rounded-2xl bg-calm-50 px-4 py-2 text-sm font-bold text-calm-700"
        >
          {message}
        </p>
      )}
      {error && (
        <p
          aria-live="polite"
          className="rounded-2xl bg-crisis-50 px-4 py-2 text-sm font-bold text-crisis-700"
        >
          {error}
        </p>
      )}
      <button type="submit" className="btn-secondary w-full" disabled={cooldown > 0 || !email}>
        {cooldown > 0 ? t('auth.verify.resendIn', { seconds: cooldown }) : t('auth.verify.resend')}
      </button>
      <Link to="/login" className="btn-ghost w-full">
        {t('common.goToLogin')}
      </Link>
    </form>
  )
}

/** Covers /verify-email/sent and /verify-email?token= (spec G-5). */
export default function VerifyEmail({ sent = false }: { sent?: boolean }) {
  const { t } = useTranslation()
  const [params] = useSearchParams()
  const location = useLocation()
  const email = (location.state as { email?: string } | null)?.email ?? ''
  const token = params.get('token')
  const [state, setState] = useState<'checking' | 'verified' | 'expired'>('checking')
  const started = useRef(false)

  useEffect(() => {
    // A link works once, so guard against React StrictMode running this effect twice.
    if (sent || !token || started.current) return
    started.current = true
    authApi
      .verifyEmail(token)
      .then(() => setState('verified'))
      .catch(() => setState('expired'))
  }, [sent, token])

  if (!sent) {
    if (!token || state === 'expired') {
      return (
        <AuthCard
          title={t('auth.verify.expiredTitle')}
          subtitle={t('auth.verify.expiredSubtitle')}
          action="comfort"
        >
          <ResendVerification initialEmail="" />
        </AuthCard>
      )
    }
    if (state === 'checking') {
      return (
        <AuthCard title={t('auth.verify.verifying')} action="think">
          <div role="status" className="h-10 animate-pulse rounded-full bg-maxi-100" />
        </AuthCard>
      )
    }
    return (
      <AuthCard
        title={t('auth.verify.doneTitle')}
        subtitle={t('auth.verify.doneSubtitle')}
        action="celebrate"
      >
        <Link to="/login" state={{ notice: 'verified' }} className="btn-primary w-full">
          {t('common.goToLogin')}
        </Link>
      </AuthCard>
    )
  }

  return (
    <AuthCard
      title={t('auth.verify.sentTitle')}
      subtitle={t('auth.verify.sentSubtitle')}
      action="idle"
    >
      <ResendVerification initialEmail={email} />
      <p className="mt-4 text-center text-xs text-ink/50">{t('auth.verify.expiredHint')}</p>
    </AuthCard>
  )
}
