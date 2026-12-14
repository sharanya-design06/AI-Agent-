import { Navigate, Outlet, useLocation } from 'react-router-dom'
import { useApp } from '../store'
import type { Role } from '../types'

const DASH: Record<Role, string> = {
  guest: '/',
  user: '/home',
  counsellor: '/counsellor',
  admin: '/admin',
}

/** Route guard per Section 6 – redirects to login or the person's own dashboard. */
export default function RequireRole({ allow }: { allow: Role[] }) {
  const { role } = useApp()
  const loc = useLocation()

  if (role === 'guest' && !allow.includes('guest')) {
    return <Navigate to={`/login?next=${encodeURIComponent(loc.pathname)}`} replace />
  }
  if (!allow.includes(role)) {
    return <Navigate to={DASH[role]} replace state={{ denied: true }} />
  }
  return <Outlet />
}

/** Guest-only pages: logged-in people go to their dashboard. */
export function GuestOnly() {
  const { role } = useApp()
  if (role !== 'guest') return <Navigate to={DASH[role]} replace />
  return <Outlet />
}
