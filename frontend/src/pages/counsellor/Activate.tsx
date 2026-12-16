import { useState, type FormEvent } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { authApi } from '../../api/auth'
import { errorMessage, fieldErrors } from '../../api/errors'
import AuthCard from '../../components/AuthCard'
import { Field } from '../../components/Field'
import { useApp } from '../../store'

export default function Activate() {
  const { t } = useTranslation()
  const nav = useNavigate()
  const { set } = useApp()
  const [params] = useSearchParams()
  const token = params.get('token') ?? ''
  const [pw, setPw] = useState('')
  const [pw2, setPw2] = useState('')
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [pageError, setPageError] = useState('')
  const [expired, setExpired] = useState(!token)
  const [busy, setBusy] = useState(false)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    const errs: Record<string, string> = {}
    if (pw.length < 14 || pw.length > 128) errs.password = t('errors.passwordLength', { min: 14 })
    if (pw !== pw2) errs.confirm_password = t('errors.passwordMismatch')
    setErrors(errs)
    setPageError('')
    if (Object.keys(errs).length > 0) return

    setBusy(true)
    try {
      await authApi.activate(token, pw, pw2)
      set('mfa', 'setup') // the server now holds a short-lived "password step done" cookie
      nav('/2fa/setup')
    } catch (err) {
      const fields = fieldErrors(err)
      if (fields.token) setExpired(true)
      setErrors(fields)
      setPageError(errorMessage(err, t))
    } finally {
      setBusy(false)
    }
  }

  if (expired) {
    return (
      <AuthCard title={t('auth.activate.title')} action="comfort">
        <p className="rounded-2xl bg-crisis-50 px-4 py-3 text-center text-sm font-bold text-crisis-700">
          {t('auth.activate.expired')}
        </p>
      </AuthCard>
    )
  }

  return (
    <AuthCard
      title={t('auth.activate.title')}
      subtitle={t('auth.activate.subtitle')}
      action="greet"
    >
      {pageError && !Object.keys(errors).length && (
        <p
          aria-live="polite"
          className="mb-4 rounded-2xl bg-crisis-50 px-4 py-2 text-sm font-bold text-crisis-700"
        >
          {pageError}
        </p>
      )}
      <form onSubmit={submit} noValidate className="space-y-4">
        <Field
          label={t('common.password')}
          type="password"
          autoComplete="new-password"
          value={pw}
          onChange={(e) => setPw(e.target.value)}
          error={errors.password}
          hint={t('auth.activate.hint')}
        />
        <Field
          label={t('common.confirmPassword')}
          type="password"
          autoComplete="new-password"
          value={pw2}
          onChange={(e) => setPw2(e.target.value)}
          error={errors.confirm_password}
        />
        <button type="submit" className="btn-primary w-full" disabled={busy}>
          {t('auth.activate.submit')}
        </button>
      </form>
    </AuthCard>
  )
}
