import { useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import AuthCard from '../../components/AuthCard'
import { Field } from '../../components/Field'

export default function ForgotPassword() {
  const [email, setEmail] = useState('')
  const [sent, setSent] = useState(false)
  const [error, setError] = useState('')

  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
      setError('Enter a valid email address.')
      return
    }
    setError('')
    setSent(true)
  }

  if (sent) {
    return (
      <AuthCard title="Check your email" action="comfort">
        <p
          aria-live="polite"
          className="rounded-2xl bg-calm-50 px-4 py-3 text-center text-sm font-bold text-calm-700"
        >
          If an account exists, we sent a link.
        </p>
        <Link to="/login" className="btn-ghost mt-4 w-full">
          Back to login
        </Link>
      </AuthCard>
    )
  }

  return (
    <AuthCard
      title="Forgot your password?"
      subtitle="We’ll email you a reset link. It expires in 30 minutes."
      action="comfort"
    >
      <form onSubmit={submit} noValidate className="space-y-4">
        <Field
          label="Email"
          type="email"
          autoComplete="email"
          placeholder="you@college.edu"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          error={error}
        />
        <button type="submit" className="btn-primary w-full">
          Send reset link
        </button>
      </form>
      <Link to="/login" className="btn-ghost mt-3 w-full">
        Back to login
      </Link>
    </AuthCard>
  )
}
