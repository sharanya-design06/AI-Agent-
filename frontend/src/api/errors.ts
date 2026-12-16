import type { TFunction } from 'i18next'
import { ApiRequestError } from './client'

/** Page-level message for an API failure (spec 8.0: 429, 5xx and network wording). */
export function errorMessage(error: unknown, t: TFunction): string {
  if (error instanceof ApiRequestError) {
    if (error.status === 429) {
      const minutes = Math.max(1, Math.ceil((error.retryAfterSeconds ?? 60) / 60))
      return t('errors.rateLimited', { count: minutes })
    }
    if (error.status >= 500) return t('errors.server')
    if (error.status === 0) return t('errors.network')
    if (error.message) return error.message
  }
  return t('errors.generic')
}

export function fieldErrors(error: unknown): Record<string, string> {
  return error instanceof ApiRequestError ? error.fields : {}
}

export function errorCode(error: unknown): string | null {
  return error instanceof ApiRequestError ? error.code : null
}
