import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import AuthCard from '../../components/AuthCard'

/** Covers both /verify-email/sent and /verify-email?token= */
export default function VerifyEmail({ sent = false }: { sent?: boolean }) {
  const [params] = useSearchParams()
  const token = params.get('token')
  const [cooldown, setCooldown] = useState(0)

  useEffect(() => {
    if (cooldown <= 0) return
    const t = setInterval(() => setCooldown((c) => c - 1), 1000)
    return () => clearInterval(t)
  }, [cooldown])

  if (!sent && token) {
    return (
      <AuthCard title="Email verified ✅" subtitle="Your account is ready." action="celebrate">
        <Link to="/login" className="btn-primary w-full">
          Go to login
        </Link>
      </AuthCard>
    )
  }

  return (
    <AuthCard
      title="Check your email 📬"
      subtitle="We sent a verification link. It expires in 24 hours."
      action="idle"
    >
      <div className="space-y-3">
        <button
          className="btn-secondary w-full"
          disabled={cooldown > 0}
          onClick={() => setCooldown(60)}
        >
          {cooldown > 0 ? `Resend available in ${cooldown}s` : 'Resend email'}
        </button>
        <Link to="/login" className="btn-ghost w-full">
          Go to login
        </Link>
      </div>
      <p className="mt-4 text-center text-xs text-ink/50">
        Did the link expire? Use Resend to get a fresh one.
      </p>
    </AuthCard>
  )
}
