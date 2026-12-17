/** Fetch wrapper for the Maxi API (spec Sections 10.1, 10.8, 8.0).
 *
 * - Cookies carry the session; JavaScript never sees a token.
 * - Unsafe methods echo the CSRF cookie in X-CSRF-Token (double-submit).
 * - On 401 it refreshes the session once, then retries; if that fails the session is over.
 */

export const API_BASE = '/api/v1'
const UNSAFE = new Set(['POST', 'PUT', 'PATCH', 'DELETE'])
const CSRF_COOKIE = 'maxi_csrf'

export class ApiRequestError extends Error {
  status: number
  code: string
  fields: Record<string, string>
  retryAfterSeconds?: number

  constructor(
    status: number,
    code: string,
    message: string,
    fields: Record<string, string> = {},
    retryAfterSeconds?: number,
  ) {
    super(message)
    this.name = 'ApiRequestError'
    this.status = status
    this.code = code
    this.fields = fields
    this.retryAfterSeconds = retryAfterSeconds
  }
}

interface ErrorEnvelope {
  error?: {
    code?: string
    message?: string
    fields?: Record<string, string>
    retry_after_seconds?: number
  }
}

export interface RequestOptions {
  /** 'redirect' (default) ends the session on a failed refresh; 'silent' just reports it. */
  onAuthFail?: 'redirect' | 'silent'
}

let sessionExpiredHandler: (() => void) | null = null
let refreshInFlight: Promise<boolean> | null = null

export function setSessionExpiredHandler(handler: (() => void) | null): void {
  sessionExpiredHandler = handler
}

function readCookie(name: string): string {
  const match = document.cookie.split('; ').find((c) => c.startsWith(`${name}=`))
  return match ? decodeURIComponent(match.slice(name.length + 1)) : ''
}

async function send(method: string, path: string, body?: unknown): Promise<Response> {
  const headers: Record<string, string> = { Accept: 'application/json' }
  if (UNSAFE.has(method)) {
    if (!readCookie(CSRF_COOKIE)) {
      // The first visit hands out the CSRF cookie; fetch one before any state change.
      await fetch(`${API_BASE}/health`, { credentials: 'include' })
    }
    headers['X-CSRF-Token'] = readCookie(CSRF_COOKIE)
  }
  const formData = body instanceof FormData
  if (body !== undefined && !formData) headers['Content-Type'] = 'application/json'
  return fetch(`${API_BASE}${path}`, {
    method,
    credentials: 'include',
    headers,
    body: body === undefined ? undefined : formData ? body : JSON.stringify(body),
  })
}

/** One refresh at a time: parallel 401s must not replay a rotated token (that revokes everything). */
function refreshSession(): Promise<boolean> {
  refreshInFlight ??= send('POST', '/auth/refresh')
    .then((r) => r.ok)
    .catch(() => false)
    .finally(() => {
      refreshInFlight = null
    })
  return refreshInFlight
}

async function toError(response: Response): Promise<ApiRequestError> {
  let envelope: ErrorEnvelope = {}
  try {
    envelope = (await response.json()) as ErrorEnvelope
  } catch {
    /* non-JSON body: fall through to the generic message */
  }
  const e = envelope.error
  const generic =
    response.status >= 500
      ? 'Something went wrong. Your data is safe.'
      : 'The request could not be completed.'
  return new ApiRequestError(
    response.status,
    e?.code ?? (response.status >= 500 ? 'INTERNAL_ERROR' : 'UNKNOWN'),
    e?.message ?? generic,
    e?.fields,
    e?.retry_after_seconds,
  )
}

export async function request<T>(
  method: string,
  path: string,
  body?: unknown,
  options: RequestOptions = {},
): Promise<T> {
  let response: Response
  try {
    response = await send(method, path, body)
  } catch {
    throw new ApiRequestError(0, 'NETWORK_ERROR', 'Network error. Please check your connection.')
  }

  // Auth endpoints answer 401 for wrong credentials, which is not an expired session.
  if (response.status === 401 && !path.startsWith('/auth/')) {
    if (await refreshSession()) {
      response = await send(method, path, body)
    } else if ((options.onAuthFail ?? 'redirect') === 'redirect') {
      sessionExpiredHandler?.()
    }
  }

  if (!response.ok) throw await toError(response)
  if (response.status === 204) return undefined as T
  return (await response.json()) as T
}

export const api = {
  get: <T>(path: string, options?: RequestOptions) => request<T>('GET', path, undefined, options),
  post: <T>(path: string, body?: unknown) => request<T>('POST', path, body ?? {}),
  put: <T>(path: string, body: unknown) => request<T>('PUT', path, body),
  patch: <T>(path: string, body: unknown) => request<T>('PATCH', path, body),
  delete: <T>(path: string, body?: unknown) => request<T>('DELETE', path, body),
}
