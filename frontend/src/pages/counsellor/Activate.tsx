import { useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import AuthCard from '../../components/AuthCard'
import { Field } from '../../components/Field'

export default function Activate() {
  const nav = useNavigate()
  const [pw, setPw] = useState('')
  const [pw2, setPw2] = useState('')
  const [errors, setErrors] = useState<Record<string, string>>({})

  const submit = (e: FormEvent) => {
    e.preventDefault()
    const errs: Record<string, string> = {}
    if (pw.length < 14 || pw.length > 128)
      errs.pw = 'Counsellor and admin passwords need 14–128 characters.'
    if (pw !== pw2) errs.pw2 = 'Passwords do not match.'
    setErrors(errs)
    if (Object.keys(errs).length === 0) nav('/2fa/setup')
  }

  return (
    <AuthCard
      title="Activate your account"
      subtitle="You were invited to Maxi. Set a password to begin — two-factor setup comes next."
      action="greet"
    >
      <form onSubmit={submit} noValidate className="space-y-4">
        <Field
          label="Password"
          type="password"
          autoComplete="new-password"
          value={pw}
          onChange={(e) => setPw(e.target.value)}
          error={errors.pw}
          hint="14–128 characters."
        />
        <Field
          label="Confirm password"
          type="password"
          autoComplete="new-password"
          value={pw2}
          onChange={(e) => setPw2(e.target.value)}
          error={errors.pw2}
        />
        <button type="submit" className="btn-primary w-full">
          Activate
        </button>
      </form>
      <p className="mt-4 text-center text-xs text-ink/50">
        Link expired? Ask your administrator to send a new invitation.
      </p>
    </AuthCard>
  )
}
