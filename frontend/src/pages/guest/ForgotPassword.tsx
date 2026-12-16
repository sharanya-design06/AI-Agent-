import { useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { authApi } from '../../api/auth'
import { errorMessage, fieldErrors } from '../../api/errors'
import AuthCard from '../../components/AuthCard'
import { Field } from '../../components/Field'

export default function ForgotPassword() {
  const { t } = useTranslation()
  const [email, setEmail] = useState('')
  const [sent, setSent] = useState(false)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    const address = email.trim().toLowerCase()
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(address)) {
      setError(t('errors.invalidEmail'))
      return
    }
    setError('')
    setBusy(true)
    try {
      await authApi.forgotPassword(address)
      setSent(true) // always the same message, whether or not the account exists
    } catch (err) {
      setError(fieldErrors(err).email ?? errorMessage(err, t))
    } finally {
      setBusy(false)
    }
  }

  if (sent) {
    return (
      <AuthCard title={t('auth.forgot.doneTitle')} action="comfort">
        <p
          aria-live="polite"
          className="rounded-2xl bg-calm-50 px-4 py-3 text-center text-sm font-bold text-calm-700"
        >
          {t('auth.forgot.done')}
        </p>
        <Link to="/login" className="btn-ghost mt-4 w-full">
          {t('common.backToLogin')}
        </Link>
      </AuthCard>
    )
  }

  return (
    <AuthCard title={t('auth.forgot.title')} subtitle={t('auth.forgot.subtitle')} action="comfort">
      <form onSubmit={submit} noValidate className="space-y-4">
        <Field
          label={t('common.email')}
          type="email"
          autoComplete="email"
          placeholder="you@college.edu"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          error={error}
        />
        <button type="submit" className="btn-primary w-full" disabled={busy}>
          {t('auth.forgot.submit')}
        </button>
      </form>
      <Link to="/login" className="btn-ghost mt-3 w-full">
        {t('common.backToLogin')}
      </Link>
    </AuthCard>
  )
}
