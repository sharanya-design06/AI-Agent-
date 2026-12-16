import { useState, type FormEvent } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import AuthCard from '../../components/AuthCard'
import { Field } from '../../components/Field'
import { useApp } from '../../store'

const SAFE_NEXT = /^\/[a-z0-9\-/]*$/i

export default function Login() {
  const { login } = useApp()
  const nav = useNavigate()
  const [params] = useSearchParams()
  const reason = params.get('reason')
  const next = params.get('next')
  const [email, setEmail] = useState('')
  const [pw, setPw] = useState('')
  const [error, setError] = useState('')

  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (!email || !pw) {
      setError('Email or password is incorrect')
      return
    }
    const role = login(email)
    if (role === 'admin' || role === 'counsellor') {
      nav('/2fa')
    } else if (next && SAFE_NEXT.test(next)) {
      nav(next)
    } else {
      nav('/home')
    }
  }

  return (
    <AuthCard title="Welcome back" subtitle="Good to see you again." action="greet">
      {reason === 'expired' && (
        <p
          aria-live="polite"
          className="mb-4 rounded-2xl bg-maxi-100 px-4 py-2 text-sm font-bold text-maxi-800"
        >
          Your session expired. Please log in again.
        </p>
      )}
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
          label="Email"
          type="email"
          autoComplete="email"
          placeholder="you@college.edu"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
        <Field
          label="Password"
          type="password"
          autoComplete="current-password"
          value={pw}
          onChange={(e) => setPw(e.target.value)}
        />
        <button type="submit" className="btn-primary w-full">
          Log in
        </button>
      </form>
      <div className="mt-4 flex justify-between text-sm">
        <Link to="/forgot-password" className="link">
          Forgot password?
        </Link>
        <Link to="/register" className="link">
          Create account
        </Link>
      </div>
      <p className="mt-5 rounded-2xl bg-calm-50 px-4 py-2 text-center text-xs text-ink/60">
        <strong>Demo:</strong> use any password. An email containing “admin” opens the admin UI,
        “coun” the counsellor UI, anything else the student UI.
      </p>
    </AuthCard>
  )
}
