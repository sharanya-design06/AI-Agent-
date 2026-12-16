import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Route, Routes, useLocation } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { api } from '../api/client'
import Shell from '../components/Shell'
import RequireRole, { GuestOnly, RequireMfa } from '../guards/RequireRole'
import { GUEST, apiError, clearCookies, fakeApi, me, renderApp, setCsrfCookie } from './helpers'

function Probe() {
  const { pathname, search } = useLocation()
  return <output data-testid="location">{pathname + search}</output>
}

function Ping() {
  return <button onClick={() => void api.get('/journal').catch(() => undefined)}>ping</button>
}

function Tree() {
  return (
    <>
      <Probe />
      <Routes>
        <Route element={<GuestOnly />}>
          <Route path="/login" element={<p>login page</p>} />
        </Route>
        <Route element={<RequireRole allow={['user']} />}>
          <Route
            path="/home"
            element={
              <>
                <p>home page</p>
                <Ping />
              </>
            }
          />
          <Route path="/mood" element={<p>mood page</p>} />
          <Route path="/onboarding" element={<p>onboarding page</p>} />
        </Route>
        <Route element={<RequireRole allow={['admin']} />}>
          <Route path="/admin" element={<p>admin page</p>} />
        </Route>
        <Route element={<RequireMfa stage="verify" />}>
          <Route path="/2fa" element={<p>2fa page</p>} />
        </Route>
      </Routes>
    </>
  )
}

const where = () => screen.getByTestId('location').textContent

beforeEach(() => {
  clearCookies()
  setCsrfCookie()
})
afterEach(() => vi.unstubAllGlobals())

describe('redirect table (spec Section 6.1)', () => {
  it('sends a guest from a protected page to /login with next', async () => {
    fakeApi({ 'GET /me': GUEST, 'POST /auth/refresh': GUEST })
    renderApp(<Tree />, '/home')
    expect(await screen.findByText('login page')).toBeInTheDocument()
    expect(where()).toBe('/login?next=%2Fhome')
  })

  it('shows a loading skeleton, not a redirect, while the session is being read', () => {
    fakeApi({ 'GET /me': () => new Promise(() => undefined) as never })
    renderApp(<Tree />, '/home')
    expect(screen.getByRole('status', { name: 'Loading' })).toBeInTheDocument()
    expect(where()).toBe('/home')
  })

  it('sends a user with onboarding incomplete to /onboarding', async () => {
    fakeApi({ 'GET /me': me('user', { onboarding_complete: false }) })
    renderApp(<Tree />, '/home')
    expect(await screen.findByText('onboarding page')).toBeInTheDocument()
  })

  it('keeps a finished user out of /onboarding', async () => {
    fakeApi({ 'GET /me': me('user') })
    renderApp(<Tree />, '/onboarding')
    expect(await screen.findByText('home page')).toBeInTheDocument()
  })

  it("sends a user who opens another role's page to their own dashboard", async () => {
    fakeApi({ 'GET /me': me('user') })
    renderApp(<Tree />, '/admin')
    expect(await screen.findByText('home page')).toBeInTheDocument()
    expect(where()).toBe('/home')
  })

  it('shows the "You do not have access" notice after such a redirect', () => {
    fakeApi({ 'GET /me': me('user') })
    const tree = (
      <Routes>
        <Route element={<Shell />}>
          <Route path="/home" element={<p>home page</p>} />
        </Route>
      </Routes>
    )
    const { unmount } = renderApp(tree, { pathname: '/home', state: { denied: true } })
    expect(screen.getByRole('alert')).toHaveTextContent('You do not have access to that page.')
    unmount()

    renderApp(tree, '/home')
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it.each([
    ['/login', '/home'],
    ['/login?next=/mood', '/mood'],
    ['/login?next=https://evil.example', '/home'],
    ['/login?next=//evil.example', '/home'],
  ])('a signed-in person opening %s lands on %s', async (route, expected) => {
    fakeApi({ 'GET /me': me('user') })
    renderApp(<Tree />, route)
    await waitFor(() => expect(where()).toBe(expected))
  })

  it('onboarding comes before next for a new user', async () => {
    fakeApi({ 'GET /me': me('user', { onboarding_complete: false }) })
    renderApp(<Tree />, '/login?next=/mood')
    await waitFor(() => expect(where()).toBe('/onboarding'))
  })

  it('keeps the two-factor page for people who passed the password step', async () => {
    fakeApi({ 'GET /me': GUEST, 'POST /auth/refresh': GUEST })
    renderApp(<Tree />, '/2fa')
    expect(await screen.findByText('login page')).toBeInTheDocument()
  })

  it('sends someone whose session expired to /login?reason=expired', async () => {
    let signedIn = true
    fakeApi({
      'GET /me': () => (signedIn ? me('user') : GUEST),
      'GET /journal': apiError(401, 'UNAUTHENTICATED', 'x'),
      'POST /auth/refresh': () => {
        signedIn = false
        return apiError(401, 'UNAUTHENTICATED', 'x')
      },
    })
    renderApp(<Tree />, '/home')
    await userEvent.click(await screen.findByRole('button', { name: 'ping' }))
    await waitFor(() => expect(where()).toBe('/login?next=%2Fhome&reason=expired'))
  })
})
