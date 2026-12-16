import { useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import AuthCard from '../../components/AuthCard'
import { Field } from '../../components/Field'

export default function ResetPassword() {
  const nav = useNavigate()
  const [pw, setPw] = useState('')
  const [pw2, setPw2] = useState('')
  const [errors, setErrors] = useState<Record<string, string>>({})

  const submit = (e: FormEvent) => {
    e.preventDefault()
    const errs: Record<string, string> = {}
    if (pw.length < 10 || pw.length > 128) errs.pw = 'Password must be 10–128 characters.'
    if (pw !== pw2) errs.pw2 = 'Passwords do not match.'
    setErrors(errs)
    if (Object.keys(errs).length === 0) nav('/login')
  }

  return (
    <AuthCard
      title="Set a new password"
      subtitle="Changing your password signs you out everywhere else."
      action="idle"
    >
      <form onSubmit={submit} noValidate className="space-y-4">
        <Field
          label="New password"
          type="password"
          autoComplete="new-password"
          value={pw}
          onChange={(e) => setPw(e.target.value)}
          error={errors.pw}
          hint="10–128 characters."
        />
        <Field
          label="Confirm new password"
          type="password"
          autoComplete="new-password"
          value={pw2}
          onChange={(e) => setPw2(e.target.value)}
          error={errors.pw2}
        />
        <button type="submit" className="btn-primary w-full">
          Save new password
        </button>
      </form>
      <p className="mt-4 text-center text-xs text-ink/50">
        Link expired?{' '}
        <Link to="/forgot-password" className="link">
          Request a new link
        </Link>
      </p>
    </AuthCard>
  )
}
