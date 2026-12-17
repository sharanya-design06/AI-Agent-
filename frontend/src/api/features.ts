import { api } from './client'
import type { ConsentKey, MoodCheckin, JournalEntry, SharingGrant } from '../types'

export interface MoodOut {
  id: string
  score: 1 | 2 | 3 | 4 | 5
  tags: string[]
  note: string | null
  created_at: string
}

export interface MoodTrendOut {
  date: string
  average: number
  count: number
}

export interface JournalOut {
  id: string
  title: string | null
  body: string
  created_at: string
  updated_at: string
}

export interface ExerciseOut {
  id: string
  type: 'breathing' | 'grounding'
  title: string
  config: Record<string, unknown>
  version: number
  active: boolean
  position: number
}

export interface SharingGrantOut {
  id: string
  counsellor_name: string
  window: SharingGrant['window']
  granted_at: string
  revoked_at?: string | null
}

export interface CounsellorClientOut {
  grant_id: string
  label: string
  window: SharingGrant['window']
  granted_at: string
}

export interface MoodSummaryOut {
  grant_id: string
  window: string
  points: MoodTrendOut[]
  weekly_average: number | null
  check_in_count: number
}

export interface AccountOut {
  id: string
  email: string
  role: string
  status: string
}

export interface CounsellorOut {
  id: string
  email: string
  display_name: string | null
  status: string
}

export interface AdminMetricOut {
  accounts_by_status: Record<string, number | string>
  daily_active_users: number | string
  check_ins_per_day: number | string
  crisis_triggers_per_day: number | string
  reminder_delivery_success: string
  chat_latency_p50_ms: number | string
  chat_latency_p95_ms: number | string
}

export interface AuditLogOut {
  id: string
  occurred_at: string
  event: string
  actor_id: string | null
  actor_role: string
  target_hash: string | null
}

export interface HealthOut {
  database: string
  scheduler_heartbeat: string | null
  push_queue_depth: number
  lyzr_reachability: string
  email_provider: string
  error_rate_5xx: string
}

export const moodApi = {
  create: (score: number, tags: string[], note?: string) =>
    api.post<MoodOut>('/mood', { score, tags, ...(note ? { note } : {}) }),
  list: (days = 90) => api.get<MoodOut[]>(`/mood?days=${days}`),
  delete: (id: string) => api.delete<{ message: string }>(`/mood/${id}`),
  deleteAll: () => api.delete<{ message: string }>('/mood'),
  trends: (range: 7 | 30 | 90) =>
    api.get<MoodTrendOut[]>(`/mood/trends?range=${range}`),
  insights: () =>
    api.get<{ available: boolean; insight: string | null }>('/mood/insights'),
}

export const journalApi = {
  create: (title: string, body: string) =>
    api.post<JournalOut>('/journal', { title: title || null, body }),
  list: (q?: string) => api.get<JournalOut[]>(`/journal${q ? `?q=${encodeURIComponent(q)}` : ''}`),
  get: (id: string) => api.get<JournalOut>(`/journal/${id}`),
  update: (id: string, title: string, body: string) =>
    api.put<JournalOut>(`/journal/${id}`, { title: title || null, body }),
  delete: (id: string) => api.delete<{ message: string }>(`/journal/${id}`),
}

export const exerciseApi = {
  list: () => api.get<ExerciseOut[]>('/exercises'),
  complete: (exercise_id: string, completed: boolean, duration_seconds: number) =>
    api.post<{ id: string }>('/coping/sessions', {
      exercise_id,
      completed,
      duration_seconds,
    }),
}

export const sharingApi = {
  create: (counsellor_code: string, window: SharingGrant['window']) =>
    api.post<SharingGrantOut>('/sharing/grants', { counsellor_code, window }),
  list: () => api.get<SharingGrantOut[]>('/sharing/grants'),
  revoke: (id: string) => api.delete<{ message: string }>(`/sharing/grants/${id}`),
}

export const counsellorApi = {
  profile: () => api.get<{ display_name: string; share_code: string }>('/counsellor/profile'),
  clients: () => api.get<CounsellorClientOut[]>('/counsellor/clients'),
  summary: (grantId: string) =>
    api.get<MoodSummaryOut>(`/counsellor/clients/${grantId}/mood-summary`),
  rotateShareCode: () =>
    api.post<{ share_code: string }>('/counsellor/share-code/rotate'),
}

export const adminApi = {
  accounts: () => api.get<AccountOut[]>('/admin/accounts'),
  setStatus: (id: string, status: 'suspended' | 'active', reason_code?: string) =>
    api.patch<{ message: string }>(`/admin/accounts/${id}/status`, {
      status,
      ...(reason_code ? { reason_code } : {}),
    }),
  counsellors: () => api.get<CounsellorOut[]>('/admin/counsellors'),
  inviteCounsellor: (email: string, display_name: string) =>
    api.post<{ id: string; status: string }>('/admin/counsellors', {
      email,
      display_name,
    }),
  resendInvitation: (id: string) =>
    api.post<{ message: string }>(`/admin/counsellors/${id}/resend`),
  exercises: () => api.get<ExerciseOut[]>('/admin/content/exercises'),
  createExercise: (body: Omit<ExerciseOut, 'id' | 'version'>) =>
    api.post<ExerciseOut>('/admin/content/exercises', body),
  updateExercise: (id: string, body: Omit<ExerciseOut, 'id' | 'version'>) =>
    api.patch<ExerciseOut>(`/admin/content/exercises/${id}`, body),
  metrics: (days = 30) => api.get<AdminMetricOut>(`/admin/metrics?days=${days}`),
  audit: (event?: string, actorRole?: string, days = 30) =>
    api.get<AuditLogOut[]>(
      `/admin/audit-logs?days=${days}${event ? `&event=${encodeURIComponent(event)}` : ''}${actorRole ? `&actor_role=${actorRole}` : ''}`,
    ),
  health: () => api.get<HealthOut>('/admin/health'),
}

export const privacyApi = {
  consents: () =>
    api.get<
      {
        key: ConsentKey
        version: number
        text: string
        required: boolean
        granted: boolean
      }[]
    >('/consents'),
  setConsent: (key: ConsentKey, granted: boolean) =>
    api.put<{ granted: boolean }>(`/consents/${key}`, { granted }),
  memory: () =>
    api.get<{ id: string; category: string; note: string; created_at: string }[]>(
      '/companion/memory',
    ),
  deleteMemory: (id: string) =>
    api.delete<{ message: string }>(`/companion/memory/${id}`),
  clearMemory: () => api.delete<{ message: string }>('/companion/memory'),
  trustedContact: () =>
    api.get<{ name: string; phone: string; relationship?: string | null } | null>(
      '/trusted-contact',
    ),
  saveTrustedContact: (name: string, phone: string, relationship?: string) =>
    api.put<{ name: string; phone: string; relationship?: string | null }>(
      '/trusted-contact',
      { name, phone, relationship: relationship || null },
    ),
  deleteTrustedContact: () =>
    api.delete<{ message: string }>('/trusted-contact'),
  export: () => api.get<Record<string, unknown>>('/me/export'),
}

export function toMood(row: MoodOut): MoodCheckin {
  return {
    id: row.id,
    score: row.score,
    tags: row.tags,
    note: row.note ?? undefined,
    at: row.created_at,
  }
}

export function toJournal(row: JournalOut): JournalEntry {
  return {
    id: row.id,
    title: row.title ?? '',
    body: row.body,
    at: row.created_at,
  }
}
