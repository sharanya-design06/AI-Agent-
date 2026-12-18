import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Route, Routes, useLocation } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import ForgotPassword from '../pages/guest/ForgotPassword'
import Login from '../pages/guest/Login'
import Register from '../pages/guest/Register'
import ResetPassword from '../pages/guest/ResetPassword'
import VerifyEmail from '../pages/guest/VerifyEmail'
import Activate from '../pages/counsellor/Activate'
import TwoFactor from '../pages/counsellor/TwoFactor'
import RequireRole, { GuestOnly, RequireMfa } from '../guards/RequireRole'
import { GUEST, apiError, clearCookies, fakeApi, me, renderApp, setCsrfCookie } from './helpers'

function Probe() {
  const { pathname, search, state } = useLocation()
  return (
    <>
      <output data-testid="location">{pathname + search}</output>
      <output data-testid="state">{JSON.stringify(state)}</output>
    </>
  )
}

function Tree() {
  return (
    <>
      <Probe />
      <Routes>
        <Route element={<GuestOnly />}>
          <Route path="/login" element={<Login />} />
          <Route path="/register" element={<Register />} />
          <Route path="/verify-email/sent" element={<VerifyEmail sent />} />
          <Route path="/verify-email" element={<VerifyEmail />} />
          <Route path="/forgot-password" element={<ForgotPassword />} />
          <Route path="/reset-password" element={<ResetPassword />} />
          <Route path="/activate" element={<Activate />} />
          <Route path="/reactivate" element={<p>reactivate page</p>} />
        </Route>
        <Route element={<RequireMfa stage="setup" />}>
          <Route path="/2fa/setup" element={<TwoFactor setup />} />
        </Route>
        <Route element={<RequireMfa stage="verify" />}>
          <Route path="/2fa" element={<TwoFactor />} />
        </Route>
        <Route element={<RequireRole allow={['user']} />}>
          <Route path="/home" element={<p>home page</p>} />
          <Route path="/onboarding" element={<p>onboarding page</p>} />
        </Route>
        <Route element={<RequireRole allow={['admin', 'counsellor']} />}>
          <Route path="/admin" element={<p>admin page</p>} />
          <Route path="/counsellor" element={<p>counsellor page</p>} />
        </Route>
      </Routes>
    </>
  )
}

const where = () => screen.getByTestId('location').textContent
const typeInto = async (label: string, text: string) =>
  userEvent.type(await screen.findByLabelText(label), text)

beforeEach(() => {
  clearCookies()
  setCsrfCookie()
})
afterEach(() => vi.unstubAllGlobals())

describe('login', () => {
  function server(loginReply: unknown) {
    let signedIn = false
    return fakeApi({
      'GET /me': () => (signedIn ? me('user') : GUEST),
      'POST /auth/login': () => {
        const reply = loginReply as { status?: number; json?: unknown }
        if (!reply.status || reply.status < 400) signedIn = true
        return reply
      },
    })
  }

  it('signs a student in and lands on /home', async () => {
    const api = server({ json: { role: 'user', status: 'active', onboarding_complete: true } })
    renderApp(<Tree />, '/login')
    await typeInto('Email', 'Student@Example.com')
    await typeInto('Password', 'correct-horse-battery-9')
    await userEvent.click(screen.getByRole('button', { name: 'Log in' }))
    expect(await screen.findByText('home page')).toBeInTheDocument()
    const call = api.calls.find((c) => c.path === '/auth/login')
    expect(call?.body).toEqual({
      email: 'student@example.com',
      password: 'correct-horse-battery-9',
    })
  })

  it('explains when login succeeds but the session cannot be loaded', async () => {
    fakeApi({
      'GET /me': GUEST,
      'POST /auth/login': {
        json: { role: 'user', status: 'active', onboarding_complete: true },
      },
      'POST /auth/refresh': GUEST,
    })
    renderApp(<Tree />, '/login')
    await typeInto('Email', 'student@example.com')
    await typeInto('Password', 'correct-horse-battery-9')
    await userEvent.click(screen.getByRole('button', { name: 'Log in' }))
    expect(
      await screen.findByText("We couldn't finish signing you in. Please try again in a moment."),
    ).toBeInTheDocument()
    expect(where()).toBe('/login')
  })

  it('shows one generic message for any wrong email or password', async () => {
    server(apiError(401, 'INVALID_CREDENTIALS', 'Email or password is incorrect'))
    renderApp(<Tree />, '/login')
    await typeInto('Email', 'student@example.com')
    await typeInto('Password', 'wrong')
    await userEvent.click(screen.getByRole('button', { name: 'Log in' }))
    expect(await screen.findByText('Email or password is incorrect')).toBeInTheDocument()
    expect(where()).toBe('/login')
  })

  it('explains an unverified email and offers to resend', async () => {
    server(apiError(403, 'EMAIL_NOT_VERIFIED', 'x'))
    renderApp(<Tree />, '/login')
    await typeInto('Email', 'student@example.com')
    await typeInto('Password', 'pw')
    await userEvent.click(screen.getByRole('button', { name: 'Log in' }))
    expect(await screen.findByText('Please verify your email first.')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Resend verification email' })).toBeInTheDocument()
  })

  it('sends a deactivated account to /reactivate', async () => {
    server(apiError(403, 'ACCOUNT_DEACTIVATED', 'x'))
    renderApp(<Tree />, '/login')
    await typeInto('Email', 'student@example.com')
    await typeInto('Password', 'pw')
    await userEvent.click(screen.getByRole('button', { name: 'Log in' }))
    await waitFor(() => expect(where()).toBe('/reactivate'))
    expect(screen.getByTestId('state')).toHaveTextContent('student@example.com')
  })

  it('says how long to wait when rate limited (spec 8.0)', async () => {
    server(apiError(429, 'RATE_LIMITED', 'x', { retry_after_seconds: 900 }))
    renderApp(<Tree />, '/login')
    await typeInto('Email', 'student@example.com')
    await typeInto('Password', 'pw')
    await userEvent.click(screen.getByRole('button', { name: 'Log in' }))
    expect(
      await screen.findByText('Too many attempts. Try again in 15 minutes.'),
    ).toBeInTheDocument()
  })

  it('tells the person their session expired', async () => {
    fakeApi({ 'GET /me': GUEST, 'POST /auth/refresh': GUEST })
    renderApp(<Tree />, '/login?reason=expired')
    expect(
      await screen.findByText('Your session expired. Please log in again.'),
    ).toBeInTheDocument()
  })

  it('shows a friendly message when the server is down', async () => {
    server(apiError(503, 'UPSTREAM_UNAVAILABLE', 'x'))
    renderApp(<Tree />, '/login')
    await typeInto('Email', 'student@example.com')
    await typeInto('Password', 'pw')
    await userEvent.click(screen.getByRole('button', { name: 'Log in' }))
    expect(await screen.findByText('Something went wrong. Your data is safe.')).toBeInTheDocument()
  })
})

describe('staff sign-in with two-factor (TC-09)', () => {
  it('password, then TOTP, then the admin dashboard — no session in between', async () => {
    let sessionExists = false
    const api = fakeApi({
      'GET /me': () => (sessionExists ? me('admin') : GUEST),
      'POST /auth/login': { json: { role: 'admin', status: 'active', onboarding_complete: true } },
      'POST /auth/login/2fa': ({ body }) => {
        if ((body as { code: string }).code !== '123456') {
          return apiError(401, 'INVALID_CREDENTIALS', 'x')
        }
        sessionExists = true
        return { json: { role: 'admin', status: 'active', onboarding_complete: true } }
      },
    })
    renderApp(<Tree />, '/login')
    await typeInto('Email', 'boss@maxi.app')
    await typeInto('Password', 'staff-correct-horse-battery-9')
    await userEvent.click(screen.getByRole('button', { name: 'Log in' }))
    await waitFor(() => expect(where()).toBe('/2fa'))
    expect(screen.queryByText('admin page')).not.toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'Confirm' }))
    expect(
      screen.getByText('Enter the 6-digit code from your authenticator app.'),
    ).toBeInTheDocument()
    expect(api.count('POST /auth/login/2fa')).toBe(0) // a malformed code never leaves the browser

    await typeInto('6-digit code', '000000')
    await userEvent.click(screen.getByRole('button', { name: 'Confirm' }))
    expect(await screen.findByText('That code is not valid.')).toBeInTheDocument()

    await userEvent.clear(screen.getByLabelText('6-digit code'))
    await typeInto('6-digit code', '123456')
    await userEvent.click(screen.getByRole('button', { name: 'Confirm' }))
    expect(await screen.findByText('admin page')).toBeInTheDocument()
  })

  it('a pending_2fa admin goes to setup, sees a QR code, and gets recovery codes once', async () => {
    let sessionExists = false
    const api = fakeApi({
      'GET /me': () => (sessionExists ? me('admin') : GUEST),
      'POST /auth/login': {
        json: { role: 'admin', status: 'pending_2fa', onboarding_complete: true },
      },
      'POST /auth/2fa/setup': {
        json: {
          secret: 'JBSWY3DPEHPK3PXP',
          otpauth_uri: 'otpauth://totp/Maxi:boss%40maxi.app?secret=JBSWY3DPEHPK3PXP&issuer=Maxi',
        },
      },
      'POST /auth/2fa/confirm': () => {
        sessionExists = true
        return {
          json: {
            role: 'admin',
            status: 'active',
            onboarding_complete: true,
            recovery_codes: ['ABCD-2345', 'EFGH-6789'],
          },
        }
      },
    })
    renderApp(<Tree />, '/login', { strict: true })
    await typeInto('Email', 'boss@maxi.app')
    await typeInto('Password', 'staff-correct-horse-battery-9')
    await userEvent.click(screen.getByRole('button', { name: 'Log in' }))
    await waitFor(() => expect(where()).toBe('/2fa/setup'))

    expect(await screen.findByRole('img', { name: /QR code/ })).toBeInTheDocument()
    expect(screen.getByText('JBSWY3DPEHPK3PXP')).toBeInTheDocument()
    expect(api.count('POST /auth/2fa/setup')).toBe(1) // StrictMode must not create two secrets

    await typeInto('6-digit code', '123456')
    await userEvent.click(screen.getByRole('button', { name: 'Confirm' }))
    expect(await screen.findByText('ABCD-2345')).toBeInTheDocument()
    expect(screen.getByText('EFGH-6789')).toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'I saved them — continue' }))
    expect(await screen.findByText('admin page')).toBeInTheDocument()
  })

  it('goes back to /login when the short password-step window has closed', async () => {
    fakeApi({
      'GET /me': GUEST,
      'POST /auth/login': {
        json: { role: 'counsellor', status: 'active', onboarding_complete: true },
      },
      'POST /auth/login/2fa': apiError(401, 'UNAUTHENTICATED', 'x'),
      'POST /auth/refresh': GUEST,
    })
    renderApp(<Tree />, '/login')
    await typeInto('Email', 'priya@clinic.org')
    await typeInto('Password', 'staff-correct-horse-battery-9')
    await userEvent.click(screen.getByRole('button', { name: 'Log in' }))
    await waitFor(() => expect(where()).toBe('/2fa'))
    await typeInto('6-digit code', '123456')
    await userEvent.click(screen.getByRole('button', { name: 'Confirm' }))
    await waitFor(() => expect(where()).toBe('/login'))
  })
})

describe('register', () => {
  it('checks the form before calling the server', async () => {
    const api = fakeApi({ 'GET /me': GUEST })
    renderApp(<Tree />, '/register')
    await userEvent.click(await screen.findByRole('button', { name: 'Create account' }))
    expect(screen.getByText('Please fix the highlighted fields.')).toBeInTheDocument()
    expect(screen.getByText('Enter a valid email address.')).toBeInTheDocument()
    expect(screen.getByText('You must be 18 or older to use Maxi.')).toBeInTheDocument()
    expect(screen.getByText('Please acknowledge this before continuing.')).toBeInTheDocument()
    expect(api.count('POST /auth/register')).toBe(0)
  })

  it('catches mismatched passwords', async () => {
    fakeApi({ 'GET /me': GUEST })
    renderApp(<Tree />, '/register')
    await typeInto('Email', 'student@example.com')
    await userEvent.type(
      (await screen.findAllByLabelText(/password/i))[0],
      'correct-horse-battery-9',
    )
    await userEvent.type(screen.getAllByLabelText(/password/i)[1], 'something-else-entirely')
    await userEvent.click(screen.getByRole('button', { name: 'Create account' }))
    expect(screen.getByText('Passwords do not match.')).toBeInTheDocument()
  })

  async function fillValid() {
    await typeInto('Email', 'Student@Example.com')
    await userEvent.type(screen.getAllByLabelText(/password/i)[0], 'correct-horse-battery-9')
    await userEvent.type(screen.getAllByLabelText(/password/i)[1], 'correct-horse-battery-9')
    await userEvent.click(screen.getByLabelText('I am 18 or older'))
    await userEvent.click(screen.getByLabelText(/not a doctor or therapist/))
  }

  it('registers and goes to "check your email"', async () => {
    const api = fakeApi({
      'GET /me': GUEST,
      'POST /auth/register': { status: 202, json: { message: 'ok' } },
    })
    renderApp(<Tree />, '/register')
    await fillValid()
    await userEvent.click(screen.getByRole('button', { name: 'Create account' }))
    await waitFor(() => expect(where()).toBe('/verify-email/sent'))
    expect(api.calls.find((c) => c.path === '/auth/register')?.body).toEqual({
      email: 'student@example.com',
      password: 'correct-horse-battery-9',
      confirm_password: 'correct-horse-battery-9',
      is_adult: true,
    })
    expect(screen.getByTestId('state')).toHaveTextContent('student@example.com')
  })

  it('shows the server’s field errors next to the field', async () => {
    fakeApi({
      'GET /me': GUEST,
      'POST /auth/register': apiError(400, 'VALIDATION_ERROR', 'x', {
        fields: { password: 'That password is too common. Please choose another.' },
      }),
    })
    renderApp(<Tree />, '/register')
    await fillValid()
    await userEvent.click(screen.getByRole('button', { name: 'Create account' }))
    expect(
      await screen.findByText('That password is too common. Please choose another.'),
    ).toBeInTheDocument()
    expect(where()).toBe('/register')
  })
})

describe('email verification', () => {
  it('verifies the token once, even under StrictMode', async () => {
    const api = fakeApi({
      'GET /me': GUEST,
      'POST /auth/verify-email': { json: { message: 'ok' } },
    })
    renderApp(<Tree />, '/verify-email?token=abcdefghijklmnop', { strict: true })
    expect(await screen.findByText('Email verified')).toBeInTheDocument()
    expect(api.count('POST /auth/verify-email')).toBe(1)
    expect(screen.getByRole('link', { name: 'Go to login' })).toBeInTheDocument()
  })

  it('an expired link offers a resend with a 60-second cooldown', async () => {
    const api = fakeApi({
      'GET /me': GUEST,
      'POST /auth/verify-email': apiError(400, 'VALIDATION_ERROR', 'x', {
        fields: { token: 'expired' },
      }),
      'POST /auth/resend-verification': { status: 202, json: { message: 'ok' } },
    })
    renderApp(<Tree />, '/verify-email?token=abcdefghijklmnop')
    expect(await screen.findByText('This link has expired')).toBeInTheDocument()
    await typeInto('Email', 'student@example.com')
    await userEvent.click(screen.getByRole('button', { name: 'Resend email' }))
    expect(await screen.findByRole('button', { name: /Resend available in 60s/ })).toBeDisabled()
    expect(api.count('POST /auth/resend-verification')).toBe(1)
  })
})

describe('password reset', () => {
  it('forgot password always shows the same message', async () => {
    fakeApi({
      'GET /me': GUEST,
      'POST /auth/forgot-password': { status: 202, json: { message: 'x' } },
    })
    renderApp(<Tree />, '/forgot-password')
    await typeInto('Email', 'whoever@example.com')
    await userEvent.click(screen.getByRole('button', { name: 'Send reset link' }))
    expect(await screen.findByText('If an account exists, we sent a link.')).toBeInTheDocument()
  })

  it('a reset page without a token asks for a new link', async () => {
    fakeApi({ 'GET /me': GUEST })
    renderApp(<Tree />, '/reset-password')
    expect(
      await screen.findByText('This link has expired or was already used.'),
    ).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Request a new link' })).toBeInTheDocument()
  })

  it('resetting goes to /login with a confirmation', async () => {
    fakeApi({ 'GET /me': GUEST, 'POST /auth/reset-password': { json: { message: 'ok' } } })
    renderApp(<Tree />, '/reset-password?token=abcdefghijklmnop')
    await typeInto('New password', 'a-brand-new-password-7')
    await typeInto('Confirm new password', 'a-brand-new-password-7')
    await userEvent.click(screen.getByRole('button', { name: 'Save new password' }))
    expect(await screen.findByText('Password changed. Please log in.')).toBeInTheDocument()
    expect(where()).toBe('/login')
  })

  it('a rejected token shows "request a new link"', async () => {
    fakeApi({
      'GET /me': GUEST,
      'POST /auth/reset-password': apiError(400, 'VALIDATION_ERROR', 'x', {
        fields: { token: 'expired' },
      }),
    })
    renderApp(<Tree />, '/reset-password?token=abcdefghijklmnop')
    await typeInto('New password', 'a-brand-new-password-7')
    await typeInto('Confirm new password', 'a-brand-new-password-7')
    await userEvent.click(screen.getByRole('button', { name: 'Save new password' }))
    expect(await screen.findByRole('link', { name: 'Request a new link' })).toBeInTheDocument()
  })
})

describe('counsellor activation', () => {
  it('needs 14 characters and then continues to two-factor setup', async () => {
    fakeApi({
      'GET /me': GUEST,
      'POST /auth/activate': {
        json: { role: 'counsellor', status: 'pending_2fa', onboarding_complete: true },
      },
      'POST /auth/2fa/setup': {
        json: {
          secret: 'JBSWY3DPEHPK3PXP',
          otpauth_uri: 'otpauth://totp/Maxi:a?secret=JBSWY3DPEHPK3PXP',
        },
      },
    })
    renderApp(<Tree />, '/activate?token=abcdefghijklmnop')
    await typeInto('Password', 'too-short-1')
    await typeInto('Confirm password', 'too-short-1')
    await userEvent.click(screen.getByRole('button', { name: 'Activate' }))
    expect(screen.getByText('Password must be 14–128 characters.')).toBeInTheDocument()

    await userEvent.clear(await screen.findByLabelText('Password', { exact: true }))
    await userEvent.clear(screen.getByLabelText('Confirm password'))
    await typeInto('Password', 'a-sufficiently-long-pass-1')
    await typeInto('Confirm password', 'a-sufficiently-long-pass-1')
    await userEvent.click(screen.getByRole('button', { name: 'Activate' }))
    await waitFor(() => expect(where()).toBe('/2fa/setup'))
  })

  it('an invitation link without a token says to ask the administrator', async () => {
    fakeApi({ 'GET /me': GUEST })
    renderApp(<Tree />, '/activate')
    expect(
      await screen.findByText(/Ask your administrator to send a new invitation/),
    ).toBeInTheDocument()
  })
})
