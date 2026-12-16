import { Navigate, Outlet, useLocation, useSearchParams } from 'react-router-dom'
import PageSkeleton from '../components/PageSkeleton'
import { useApp, type MfaStage } from '../store'
import type { Role } from '../types'
import { DASHBOARD, landingPath } from './routes'

/**
 * Route guard for the redirect table in spec Section 6. This only decides what the browser
 * shows: the back end enforces the same rules on every endpoint (SEC-08).
 */
export default function RequireRole({ allow }: { allow: Role[] }) {
  const { role, authReady, onboardingComplete, sessionExpired } = useApp()
  const location = useLocation()

  if (!authReady) return <PageSkeleton />

  if (role === 'guest') {
    const params = new URLSearchParams({ next: location.pathname })
    if (sessionExpired) params.set('reason', 'expired')
    return <Navigate to={`/login?${params.toString()}`} replace />
  }
  if (!allow.includes(role)) {
    return <Navigate to={DASHBOARD[role]} replace state={{ denied: true }} />
  }
  if (role === 'user') {
    if (!onboardingComplete && location.pathname !== '/onboarding') {
      return <Navigate to="/onboarding" replace />
    }
    if (onboardingComplete && location.pathname === '/onboarding') {
      return <Navigate to="/home" replace />
    }
  }
  return <Outlet />
}

/** Login, register and similar pages: a signed-in person is sent to their own dashboard. */
export function GuestOnly() {
  const { role, authReady, onboardingComplete } = useApp()
  const [params] = useSearchParams()

  if (!authReady) return <PageSkeleton />
  if (role !== 'guest') {
    return <Navigate to={landingPath(role, onboardingComplete, params.get('next'))} replace />
  }
  return <Outlet />
}

/** The two-factor pages: reachable only straight after the password step (or activation). */
export function RequireMfa({ stage }: { stage: Exclude<MfaStage, null> }) {
  const { role, authReady, mfa } = useApp()

  if (!authReady) return <PageSkeleton />
  if (role !== 'guest') return <Navigate to={DASHBOARD[role]} replace />
  if (mfa !== stage) return <Navigate to="/login" replace />
  return <Outlet />
}
