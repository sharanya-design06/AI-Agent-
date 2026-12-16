import { useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { authApi } from '../../api/auth'
import { errorMessage, fieldErrors } from '../../api/errors'
import AuthCard from '../../components/AuthCard'
import { Checkbox, Field } from '../../components/Field'

const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/

function strength(pw: string): { key: string; cls: string; w: string } | null {
  if (!pw) return null
  if (pw.length < 10) return { key: 'strengthShort', cls: 'bg-crisis-500', w: 'w-1/4' }
  if (pw.length < 14) return { key: 'strengthOkay', cls: 'bg-amber-400', w: 'w-2/4' }
  if (!/[0-9]/.test(pw) || !/[A-Za-z]/.test(pw)) {
    return { key: 'strengthGood', cls: 'bg-calm-400', w: 'w-3/4' }
  }
  return { key: 'strengthStrong', cls: 'bg-calm-500', w: 'w-full' }
}

export default function Register() {
  const { t } = useTranslation()
  const nav = useNavigate()
  const [form, setForm] = useState({ email: '', pw: '', pw2: '', adult: false, notDoctor: false })
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [pageError, setPageError] = useState('')
  const [busy, setBusy] = useState(false)
  const st = strength(form.pw)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    // The server is authoritative (BR-01 to BR-04); this mirrors it for quick feedback.
    const errs: Record<string, string> = {}
    const email = form.email.trim().toLowerCase()
    if (!EMAIL.test(email) || email.length > 254) errs.email = t('errors.invalidEmail')
    if (form.pw.length < 10 || form.pw.length > 128)
      errs.password = t('errors.passwordLength', { min: 10 })
    if (form.pw !== form.pw2) errs.confirm_password = t('errors.passwordMismatch')
    if (!form.adult) errs.is_adult = t('auth.register.adultRequired')
    if (!form.notDoctor) errs.notDoctor = t('auth.register.notDoctorRequired')
    setErrors(errs)
    setPageError('')
    if (Object.keys(errs).length > 0) return

    setBusy(true)
    try {
      await authApi.register({
        email,
        password: form.pw,
        confirm_password: form.pw2,
        is_adult: form.adult,
      })
      nav('/verify-email/sent', { state: { email } })
    } catch (error) {
      setErrors(fieldErrors(error))
      setPageError(errorMessage(error, t))
    } finally {
      setBusy(false)
    }
  }

  return (
    <AuthCard
      title={t('auth.register.title')}
      subtitle={t('auth.register.subtitle')}
      action="greet"
    >
      {(pageError || Object.keys(errors).length > 0) && (
        <p
          aria-live="polite"
          className="mb-4 rounded-2xl bg-crisis-50 px-4 py-2 text-sm font-bold text-crisis-700"
        >
          {Object.keys(errors).length > 0 ? t('errors.fixFields') : pageError}
        </p>
      )}
      <form onSubmit={submit} noValidate className="space-y-4">
        <Field
          label={t('common.email')}
          type="email"
          autoComplete="email"
          placeholder={t('auth.register.emailPlaceholder')}
          value={form.email}
          onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))}
          error={errors.email}
        />
        <div>
          <Field
            label={t('common.password')}
            type="password"
            autoComplete="new-password"
            value={form.pw}
            onChange={(e) => setForm((f) => ({ ...f, pw: e.target.value }))}
            error={errors.password}
            hint={t('auth.register.passwordHint')}
          />
          {st && (
            <div className="mt-2" aria-live="polite">
              <div className="h-1.5 w-full rounded-full bg-maxi-100">
                <div className={`h-1.5 rounded-full ${st.cls} ${st.w}`} />
              </div>
              <p className="mt-1 text-xs text-ink/60">{t(`auth.register.${st.key}`)}</p>
            </div>
          )}
        </div>
        <Field
          label={t('common.confirmPassword')}
          type="password"
          autoComplete="new-password"
          value={form.pw2}
          onChange={(e) => setForm((f) => ({ ...f, pw2: e.target.value }))}
          error={errors.confirm_password}
        />
        <div className="space-y-3 rounded-2xl bg-maxi-50 p-4">
          <Checkbox
            label={t('auth.register.adult')}
            checked={form.adult}
            onChange={(e) => setForm((f) => ({ ...f, adult: e.target.checked }))}
          />
          {errors.is_adult && (
            <p className="text-xs font-bold text-crisis-700">{errors.is_adult}</p>
          )}
          <Checkbox
            label={t('auth.register.notDoctor')}
            checked={form.notDoctor}
            onChange={(e) => setForm((f) => ({ ...f, notDoctor: e.target.checked }))}
          />
          {errors.notDoctor && (
            <p className="text-xs font-bold text-crisis-700">{errors.notDoctor}</p>
          )}
        </div>
        <button type="submit" className="btn-primary w-full" disabled={busy}>
          {t('auth.register.submit')}
        </button>
      </form>
      <p className="mt-4 text-center text-sm">
        {t('auth.register.haveAccount')}{' '}
        <Link to="/login" className="link">
          {t('auth.register.logIn')}
        </Link>
      </p>
    </AuthCard>
  )
}
