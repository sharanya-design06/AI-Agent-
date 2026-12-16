import type { Role } from '../types'

/** Each role's home page (spec Section 6.1). */
export const DASHBOARD: Record<Role, string> = {
  guest: '/',
  user: '/home',
  counsellor: '/counsellor',
  admin: '/admin',
}

/**
 * Pages a person may be sent back to after logging in. Anything else in `next` is ignored,
 * which is what stops open redirects (spec 6.2, TC-23).
 */
const ALLOWED_NEXT: Record<Exclude<Role, 'guest'>, RegExp[]> = {
  user: [
    /^\/home$/,
    /^\/mood$/,
    /^\/coping\/(breathing|grounding)$/,
    /^\/journal(\/new|\/[\w-]+)?$/,
    /^\/assistant\/(reminders|todos|routines)$/,
    /^\/privacy-centre$/,
    /^\/settings$/,
  ],
  counsellor: [/^\/counsellor$/, /^\/counsellor\/clients\/[\w-]+$/, /^\/counsellor\/settings$/],
  admin: [/^\/admin(\/(accounts|counsellors|content|audit|health))?$/],
}

export function safeNext(next: string | null | undefined, role: Role): string | null {
  if (!next || role === 'guest') return null
  // Relative path only: no scheme, no protocol-relative "//host", no backslash tricks.
  if (!next.startsWith('/') || next.startsWith('//') || next.includes('\\')) return null
  if ([...next].some((ch) => ch.charCodeAt(0) < 32)) return null // control characters
  const path = next.split(/[?#]/)[0]
  return ALLOWED_NEXT[role].some((pattern) => pattern.test(path)) ? next : null
}

/** Where a signed-in person lands (spec 6.1): onboarding first for new users, then `next`. */
export function landingPath(role: Role, onboardingComplete: boolean, next?: string | null): string {
  if (role === 'user' && !onboardingComplete) return '/onboarding'
  return safeNext(next, role) ?? DASHBOARD[role]
}
