import { useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import AuthCard from '../../components/AuthCard'
import { Field } from '../../components/Field'
import { useApp } from '../../store'

export default function Reactivate() {
  const { login } = useApp()
  const nav = useNavigate()
  const [email, setEmail] = useState('')
  const [pw, setPw] = useState('')
  const [error, setError] = useState('')

  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (!email || !pw) {
      setError('Email or password is incorrect')
      return
    }
    login(email)
    nav('/home')
  }

  return (
    <AuthCard
      title="Welcome back 💜"
      subtitle="Your account was deactivated, but everything is still here, safe and encrypted."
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
          label="Email"
          type="email"
          autoComplete="email"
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
          Reactivate my account
        </button>
      </form>
      <Link to="/" className="btn-ghost mt-3 w-full">
        Cancel
      </Link>
    </AuthCard>
  )
}
