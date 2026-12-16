import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiRequestError, api, request, setSessionExpiredHandler } from '../api/client'
import { apiError, clearCookies, fakeApi, setCsrfCookie } from './helpers'

beforeEach(() => {
  clearCookies()
  setCsrfCookie()
})
afterEach(() => {
  vi.unstubAllGlobals()
  setSessionExpiredHandler(null)
})

describe('api client', () => {
  it('echoes the CSRF cookie in X-CSRF-Token on unsafe requests only', async () => {
    const server = fakeApi({ 'POST /thing': { json: {} }, 'GET /thing': { json: {} } })
    await api.post('/thing', { a: 1 })
    await api.get('/thing')
    expect(server.calls[0].headers['X-CSRF-Token']).toBe('csrf-test-token')
    expect(server.calls[1].headers['X-CSRF-Token']).toBeUndefined()
  })

  it('fetches a CSRF cookie first when the browser has none', async () => {
    clearCookies()
    const server = fakeApi({ 'GET /health': { json: {} }, 'POST /thing': { json: {} } })
    await api.post('/thing')
    expect(server.calls.map((c) => `${c.method} ${c.path}`)).toEqual(['GET /health', 'POST /thing'])
  })

  it('turns the error envelope into an ApiRequestError', async () => {
    fakeApi({
      'POST /x': apiError(400, 'VALIDATION_ERROR', 'Check fields', {
        fields: { email: 'Bad email' },
      }),
      'POST /y': apiError(429, 'RATE_LIMITED', 'Slow down', { retry_after_seconds: 120 }),
    })
    const first = await api.post('/x').catch((e: unknown) => e)
    expect(first).toBeInstanceOf(ApiRequestError)
    expect(first).toMatchObject({
      status: 400,
      code: 'VALIDATION_ERROR',
      fields: { email: 'Bad email' },
    })
    expect(await api.post('/y').catch((e: unknown) => e)).toMatchObject({
      status: 429,
      retryAfterSeconds: 120,
    })
  })

  it('reports a network failure as status 0', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('offline')))
    expect(await api.get('/me').catch((e: unknown) => e)).toMatchObject({
      status: 0,
      code: 'NETWORK_ERROR',
    })
  })

  it('refreshes once after a 401 and retries the request', async () => {
    let attempts = 0
    const server = fakeApi({
      'GET /me': () =>
        attempts++ === 0 ? apiError(401, 'UNAUTHENTICATED', 'x') : { json: { ok: 1 } },
      'POST /auth/refresh': { json: {} },
    })
    expect(await api.get('/me')).toEqual({ ok: 1 })
    expect(server.count('POST /auth/refresh')).toBe(1)
    expect(server.count('GET /me')).toBe(2)
  })

  it('shares one refresh between parallel 401s so a rotated token is not replayed', async () => {
    const seen = new Set<string>()
    const server = fakeApi({
      'GET /a': ({ path }) =>
        seen.has(path)
          ? { json: { a: 1 } }
          : (seen.add(path), apiError(401, 'UNAUTHENTICATED', 'x')),
      'GET /b': ({ path }) =>
        seen.has(path)
          ? { json: { b: 1 } }
          : (seen.add(path), apiError(401, 'UNAUTHENTICATED', 'x')),
      'POST /auth/refresh': { json: {} },
    })
    const [a, b] = await Promise.all([api.get('/a'), api.get('/b')])
    expect([a, b]).toEqual([{ a: 1 }, { b: 1 }])
    expect(server.count('POST /auth/refresh')).toBe(1)
  })

  it('ends the session when the refresh fails', async () => {
    const expired = vi.fn()
    setSessionExpiredHandler(expired)
    fakeApi({
      'GET /journal': apiError(401, 'UNAUTHENTICATED', 'x'),
      'POST /auth/refresh': apiError(401, 'UNAUTHENTICATED', 'x'),
    })
    await expect(api.get('/journal')).rejects.toBeInstanceOf(ApiRequestError)
    expect(expired).toHaveBeenCalledTimes(1)
  })

  it('stays quiet for the silent "who am I" check a guest makes', async () => {
    const expired = vi.fn()
    setSessionExpiredHandler(expired)
    fakeApi({
      'GET /me': apiError(401, 'UNAUTHENTICATED', 'x'),
      'POST /auth/refresh': apiError(401, 'UNAUTHENTICATED', 'x'),
    })
    await expect(request('GET', '/me', undefined, { onAuthFail: 'silent' })).rejects.toBeDefined()
    expect(expired).not.toHaveBeenCalled()
  })

  it('does not treat a wrong password as an expired session', async () => {
    const expired = vi.fn()
    setSessionExpiredHandler(expired)
    const server = fakeApi({ 'POST /auth/login': apiError(401, 'INVALID_CREDENTIALS', 'nope') })
    await expect(api.post('/auth/login', {})).rejects.toMatchObject({ code: 'INVALID_CREDENTIALS' })
    expect(server.count('POST /auth/refresh')).toBe(0)
    expect(expired).not.toHaveBeenCalled()
  })
})
