import { api } from './client'

export interface SessionResult {
  role: 'user' | 'counsellor' | 'admin'
  status: string
  onboarding_complete: boolean
}

export interface TwoFactorConfirmResult extends SessionResult {
  recovery_codes: string[]
}

export interface Profile {
  display_name: string | null
  timezone: string
  language: string
  companion_sound: boolean
  push_show_text: boolean
  chat_retention_days: number
  onboarding_complete: boolean
}

export interface Me {
  email: string
  role: 'user' | 'counsellor' | 'admin'
  status: string
  profile: Profile | null
}

export interface RegisterInput {
  email: string
  password: string
  confirm_password: string
  is_adult: boolean
}

export const authApi = {
  register: (body: RegisterInput) => api.post<{ message: string }>('/auth/register', body),
  verifyEmail: (token: string) => api.post<{ message: string }>('/auth/verify-email', { token }),
  resendVerification: (email: string) =>
    api.post<{ message: string }>('/auth/resend-verification', { email }),
  login: (email: string, password: string) =>
    api.post<SessionResult>('/auth/login', { email, password }),
  login2fa: (code: string) => api.post<SessionResult>('/auth/login/2fa', { code }),
  logout: () => api.post<{ message: string }>('/auth/logout'),
  forgotPassword: (email: string) =>
    api.post<{ message: string }>('/auth/forgot-password', { email }),
  resetPassword: (token: string, password: string, confirm_password: string) =>
    api.post<{ message: string }>('/auth/reset-password', { token, password, confirm_password }),
  activate: (token: string, password: string, confirm_password: string) =>
    api.post<SessionResult>('/auth/activate', { token, password, confirm_password }),
  twoFactorSetup: () => api.post<{ secret: string; otpauth_uri: string }>('/auth/2fa/setup'),
  twoFactorConfirm: (code: string) =>
    api.post<TwoFactorConfirmResult>('/auth/2fa/confirm', { code }),
  reactivate: (email: string, password: string) =>
    api.post<SessionResult>('/auth/reactivate', { email, password }),
}

export const meApi = {
  /** Silent: a guest asking "who am I?" gets a 401, which is normal and not an expiry. */
  get: () => api.get<Me>('/me', { onAuthFail: 'silent' }),
  update: (changes: Partial<Omit<Profile, 'language'>> & { language?: 'en' }) =>
    api.patch<Me>('/me', changes),
  changePassword: (current_password: string, new_password: string, confirm_password: string) =>
    api.post<{ message: string }>('/me/password', {
      current_password,
      new_password,
      confirm_password,
    }),
  deactivate: (password: string) => api.post<{ message: string }>('/me/deactivate', { password }),
  deleteAccount: (password: string) =>
    api.delete<{ message: string }>('/me', { password, confirmation: 'DELETE' }),
}
