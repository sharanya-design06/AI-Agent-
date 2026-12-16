import { useState, type FormEvent } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { authApi } from '../../api/auth'
import { errorMessage, fieldErrors } from '../../api/errors'
import AuthCard from '../../components/AuthCard'
import { Field } from '../../components/Field'

/** Shared by /reset-password (guests) and /activate (invited counsellors). */
export default function ResetPassword() {
  const { t } = useTranslation()
  const nav = useNavigate()
  const [params] = useSearchParams()
  const token = params.get('token') ?? ''
  const [pw, setPw] = useState('')
  const [pw2, setPw2] = useState('')
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [pageError, setPageError] = useState('')
  const [linkExpired, setLinkExpired] = useState(!token)
  const [busy, setBusy] = useState(false)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    const errs: Record<string, string> = {}
    if (pw.length < 10 || pw.length > 128) errs.password = t('errors.passwordLength', { min: 10 })
    if (pw !== pw2) errs.confirm_password = t('errors.passwordMismatch')
    setErrors(errs)
    setPageError('')
    if (Object.keys(errs).length > 0) return

    setBusy(true)
    try {
      await authApi.resetPassword(token, pw, pw2)
      nav('/login', { state: { notice: 'passwordChanged' } })
    } catch (err) {
      const fields = fieldErrors(err)
      if (fields.token) setLinkExpired(true)
      setErrors(fields)
      setPageError(errorMessage(err, t))
    } finally {
      setBusy(false)
    }
  }

  if (linkExpired) {
    return (
      <AuthCard title={t('auth.reset.title')} action="comfort">
        <p className="rounded-2xl bg-crisis-50 px-4 py-3 text-center text-sm font-bold text-crisis-700">
          {t('auth.reset.expired')}
        </p>
        <Link to="/forgot-password" className="btn-primary mt-4 w-full">
          {t('auth.reset.requestNew')}
        </Link>
      </AuthCard>
    )
  }

  return (
    <AuthCard title={t('auth.reset.title')} subtitle={t('auth.reset.subtitle')} action="idle">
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
          label={t('auth.reset.newPassword')}
          type="password"
          autoComplete="new-password"
          value={pw}
          onChange={(e) => setPw(e.target.value)}
          error={errors.password}
          hint={t('auth.register.passwordHint')}
        />
        <Field
          label={t('auth.reset.confirmNewPassword')}
          type="password"
          autoComplete="new-password"
          value={pw2}
          onChange={(e) => setPw2(e.target.value)}
          error={errors.confirm_password}
        />
        <button type="submit" className="btn-primary w-full" disabled={busy}>
          {t('auth.reset.submit')}
        </button>
      </form>
    </AuthCard>
  )
}
