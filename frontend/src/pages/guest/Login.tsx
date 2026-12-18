import { useState, type FormEvent } from 'react'
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { authApi } from '../../api/auth'
import { errorCode, errorMessage } from '../../api/errors'
import AuthCard from '../../components/AuthCard'
import { Field } from '../../components/Field'
import { useApp } from '../../store'

type Notice = 'passwordChanged' | 'verified' | undefined

export default function Login() {
  const { t } = useTranslation()
  const { refreshMe, set } = useApp()
  const nav = useNavigate()
  const location = useLocation()
  const [params] = useSearchParams()
  const [email, setEmail] = useState('')
  const [pw, setPw] = useState('')
  const [error, setError] = useState('')
  const [needsVerification, setNeedsVerification] = useState(false)
  const [busy, setBusy] = useState(false)
  const notice = (location.state as { notice?: Notice } | null)?.notice

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setError('')
    setNeedsVerification(false)
    const address = email.trim().toLowerCase()
    if (!address || !pw) {
      setError(t('auth.login.invalid'))
      return
    }
    setBusy(true)
    try {
      const result = await authApi.login(address, pw)
      if (result.role === 'user') {
        // The session cookies are set; reading /me updates the app, and the guard on this
        // route then sends the person to onboarding, `next`, or their dashboard (spec 6.1).
        const me = await refreshMe()
        if (!me) setError(t('auth.login.sessionStartFailed'))
      } else {
        // Counsellors and admins have no session until their TOTP step is done.
        const setup = result.status === 'pending_2fa'
        set('mfa', setup ? 'setup' : 'verify')
        nav(setup ? '/2fa/setup' : '/2fa')
      }
    } catch (err) {
      switch (errorCode(err)) {
        case 'INVALID_CREDENTIALS':
          setError(t('auth.login.invalid'))
          break
        case 'EMAIL_NOT_VERIFIED':
          setError(t('auth.login.notVerified'))
          setNeedsVerification(true)
          break
        case 'ACCOUNT_SUSPENDED':
          setError(t('auth.login.suspended'))
          break
        case 'ACCOUNT_DEACTIVATED':
          nav('/reactivate', { state: { email: address } })
          break
        default:
          setError(errorMessage(err, t))
      }
    } finally {
      setBusy(false)
    }
  }

  return (
    <AuthCard title={t('auth.login.title')} subtitle={t('auth.login.subtitle')} action="greet">
      {params.get('reason') === 'expired' && (
        <p
          aria-live="polite"
          className="mb-4 rounded-2xl bg-maxi-100 px-4 py-2 text-sm font-bold text-maxi-800"
        >
          {t('auth.login.expired')}
        </p>
      )}
      {notice && (
        <p
          aria-live="polite"
          className="mb-4 rounded-2xl bg-calm-50 px-4 py-2 text-sm font-bold text-calm-700"
        >
          {t(notice === 'passwordChanged' ? 'auth.login.passwordChanged' : 'auth.login.verified')}
        </p>
      )}
      {error && (
        <p
          aria-live="polite"
          className="mb-4 rounded-2xl bg-crisis-50 px-4 py-2 text-sm font-bold text-crisis-700"
        >
          {error}
          {needsVerification && (
            <>
              {' '}
              <Link
                to="/verify-email/sent"
                state={{ email: email.trim().toLowerCase() }}
                className="link"
              >
                {t('auth.login.verifyLink')}
              </Link>
            </>
          )}
        </p>
      )}
      <form onSubmit={submit} noValidate className="space-y-4">
        <Field
          label={t('common.email')}
          type="email"
          autoComplete="email"
          placeholder="you@college.edu"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
        <Field
          label={t('common.password')}
          type="password"
          autoComplete="current-password"
          value={pw}
          onChange={(e) => setPw(e.target.value)}
        />
        <button type="submit" className="btn-primary w-full" disabled={busy}>
          {t('auth.login.submit')}
        </button>
      </form>
      <div className="mt-4 flex justify-between text-sm">
        <Link to="/forgot-password" className="link">
          {t('auth.login.forgot')}
        </Link>
        <Link to="/register" className="link">
          {t('auth.login.create')}
        </Link>
      </div>
    </AuthCard>
  )
}
