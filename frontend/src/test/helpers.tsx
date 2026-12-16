import { render } from '@testing-library/react'
import { StrictMode, type ReactElement } from 'react'
import { MemoryRouter } from 'react-router-dom'
import { vi } from 'vitest'
import '../i18n'
import { AppProvider } from '../store'

export interface FakeRequest {
  method: string
  path: string
  body: unknown
  headers: Record<string, string>
}
export interface FakeReply {
  status?: number
  json?: unknown
}
type Handler = (request: FakeRequest) => FakeReply | Promise<FakeReply>

export function apiError(
  status: number,
  code: string,
  message: string,
  extra: Record<string, unknown> = {},
): FakeReply {
  return { status, json: { error: { code, message, ...extra } } }
}

export const GUEST: FakeReply = apiError(401, 'UNAUTHENTICATED', 'Please log in to continue.')

export function me(
  role: 'user' | 'counsellor' | 'admin' = 'user',
  profile: Record<string, unknown> = {},
): FakeReply {
  return {
    json: {
      email: 'student@example.com',
      role,
      status: 'active',
      profile: {
        display_name: null,
        timezone: 'Asia/Kolkata',
        language: 'en',
        companion_sound: true,
        push_show_text: false,
        chat_retention_days: 30,
        onboarding_complete: true,
        ...profile,
      },
    },
  }
}

/** Replace fetch with a fake server. Keys look like "POST /auth/login". Unknown routes 404. */
export function fakeApi(handlers: Record<string, Handler | FakeReply>) {
  const calls: FakeRequest[] = []
  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input).replace('/api/v1', '')
    const method = (init?.method ?? 'GET').toUpperCase()
    const request: FakeRequest = {
      method,
      path: url,
      body: init?.body ? JSON.parse(String(init.body)) : undefined,
      headers: (init?.headers as Record<string, string>) ?? {},
    }
    calls.push(request)
    const handler = handlers[`${method} ${url}`] ?? handlers[`${method} ${url.split('?')[0]}`]
    const reply: FakeReply = handler
      ? typeof handler === 'function'
        ? await handler(request)
        : handler
      : apiError(404, 'NOT_FOUND', 'Not found.')
    return new Response(JSON.stringify(reply.json ?? {}), {
      status: reply.status ?? 200,
      headers: { 'Content-Type': 'application/json' },
    })
  })
  vi.stubGlobal('fetch', fetchMock)
  return {
    calls,
    fetchMock,
    count: (key: string) => calls.filter((c) => `${c.method} ${c.path}` === key).length,
  }
}

export function setCsrfCookie(value = 'csrf-test-token') {
  document.cookie = `maxi_csrf=${value}; path=/`
}

export function clearCookies() {
  for (const cookie of document.cookie.split('; ')) {
    document.cookie = `${cookie.split('=')[0]}=; max-age=0; path=/`
  }
}

export function renderApp(
  ui: ReactElement,
  route: string | { pathname: string; state?: unknown } = '/',
  { strict = false } = {},
) {
  const tree = (
    <AppProvider>
      <MemoryRouter initialEntries={[route]}>{ui}</MemoryRouter>
    </AppProvider>
  )
  return render(strict ? <StrictMode>{tree}</StrictMode> : tree)
}
