import { useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import AuthCard from '../../components/AuthCard'
import { Field, Checkbox } from '../../components/Field'

function strength(pw: string) {
  if (!pw) return null
  if (pw.length < 10)
    return { label: 'Too short (10+ characters)', cls: 'bg-crisis-500', w: 'w-1/4' }
  if (pw.length < 14) return { label: 'Okay', cls: 'bg-amber-400', w: 'w-2/4' }
  if (!/[0-9]/.test(pw) || !/[A-Za-z]/.test(pw))
    return { label: 'Good', cls: 'bg-calm-400', w: 'w-3/4' }
  return { label: 'Strong', cls: 'bg-calm-500', w: 'w-full' }
}

export default function Register() {
  const nav = useNavigate()
  const [form, setForm] = useState({ email: '', pw: '', pw2: '', adult: false, notDoctor: false })
  const [errors, setErrors] = useState<Record<string, string>>({})
  const st = strength(form.pw)

  const submit = (e: FormEvent) => {
    e.preventDefault()
    const errs: Record<string, string> = {}
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(form.email)) errs.email = 'Enter a valid email address.'
    if (form.pw.length < 10 || form.pw.length > 128) errs.pw = 'Password must be 10–128 characters.'
    if (form.pw !== form.pw2) errs.pw2 = 'Passwords do not match.'
    if (!form.adult) errs.adult = 'You must be 18 or older to use Maxi.'
    if (!form.notDoctor) errs.notDoctor = 'Please acknowledge this before continuing.'
    setErrors(errs)
    if (Object.keys(errs).length === 0) nav('/verify-email/sent')
  }

  return (
    <AuthCard
      title="Create your account"
      subtitle="Free for students. You stay in control of your data."
      action="greet"
    >
      {Object.keys(errors).length > 0 && (
        <p
          aria-live="polite"
          className="mb-4 rounded-2xl bg-crisis-50 px-4 py-2 text-sm font-bold text-crisis-700"
        >
          Please fix the highlighted fields below.
        </p>
      )}
      <form onSubmit={submit} noValidate className="space-y-4">
        <Field
          label="Email"
          type="email"
          autoComplete="email"
          placeholder="you@college.edu"
          value={form.email}
          onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))}
          error={errors.email}
        />
        <div>
          <Field
            label="Password"
            type="password"
            autoComplete="new-password"
            value={form.pw}
            onChange={(e) => setForm((f) => ({ ...f, pw: e.target.value }))}
            error={errors.pw}
            hint="10–128 characters. Avoid common passwords."
          />
          {st && (
            <div className="mt-2" aria-live="polite">
              <div className="h-1.5 w-full rounded-full bg-maxi-100">
                <div className={`h-1.5 rounded-full ${st.cls} ${st.w}`} />
              </div>
              <p className="mt-1 text-xs text-ink/60">{st.label}</p>
            </div>
          )}
        </div>
        <Field
          label="Confirm password"
          type="password"
          autoComplete="new-password"
          value={form.pw2}
          onChange={(e) => setForm((f) => ({ ...f, pw2: e.target.value }))}
          error={errors.pw2}
        />
        <div className="space-y-3 rounded-2xl bg-maxi-50 p-4">
          <Checkbox
            label="I am 18 or older"
            checked={form.adult}
            onChange={(e) => setForm((f) => ({ ...f, adult: e.target.checked }))}
          />
          {errors.adult && <p className="text-xs font-bold text-crisis-700">{errors.adult}</p>}
          <Checkbox
            label={
              <>
                I understand Maxi is an AI companion, <strong>not a doctor or therapist</strong>
              </>
            }
            checked={form.notDoctor}
            onChange={(e) => setForm((f) => ({ ...f, notDoctor: e.target.checked }))}
          />
          {errors.notDoctor && (
            <p className="text-xs font-bold text-crisis-700">{errors.notDoctor}</p>
          )}
        </div>
        <button type="submit" className="btn-primary w-full">
          Create account
        </button>
      </form>
      <p className="mt-4 text-center text-sm">
        Already have an account?{' '}
        <Link to="/login" className="link">
          Log in
        </Link>
      </p>
    </AuthCard>
  )
}
