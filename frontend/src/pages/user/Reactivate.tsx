import { useState, type FormEvent } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { authApi } from '../../api/auth'
import { errorCode, errorMessage } from '../../api/errors'
import AuthCard from '../../components/AuthCard'
import { Field } from '../../components/Field'
import { useApp } from '../../store'

export default function Reactivate() {
  const { t } = useTranslation()
  const { refreshMe } = useApp()
  const location = useLocation()
  const [email, setEmail] = useState((location.state as { email?: string } | null)?.email ?? '')
  const [pw, setPw] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setError('')
    setBusy(true)
    try {
      await authApi.reactivate(email.trim().toLowerCase(), pw)
      await refreshMe() // the guard on this route then sends the person to their dashboard
    } catch (err) {
      setError(
        errorCode(err) === 'INVALID_CREDENTIALS' ? t('auth.login.invalid') : errorMessage(err, t),
      )
    } finally {
      setBusy(false)
    }
  }

  return (
    <AuthCard
      title={t('auth.reactivate.title')}
      subtitle={t('auth.reactivate.subtitle')}
      action="comfort"
    >
      {error && (
        <p
          aria-live="polite"
          className="mb-4 rounded-2xl bg-crisis-50 px-4 py-2 text-sm font-bold text-crisis-700"
        >
          {error}
        </p>
      )}
      <form onSubmit={submit} noValidate className="space-y-4">
        <Field
          label={t('common.email')}
          type="email"
          autoComplete="email"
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
          {t('auth.reactivate.submit')}
        </button>
      </form>
      <Link to="/" className="btn-ghost mt-3 w-full">
        {t('auth.reactivate.cancel')}
      </Link>
    </AuthCard>
  )
}
