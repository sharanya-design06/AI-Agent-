export type Role = 'guest' | 'user' | 'counsellor' | 'admin'

export type CompanionAction =
  | 'idle'
  | 'greet'
  | 'listen'
  | 'think'
  | 'comfort'
  | 'encourage'
  | 'celebrate'
  | 'guide_breathing'
  | 'rest'

export type ConsentKey =
  | 'core_processing'
  | 'ai_chat'
  | 'voice_analysis'
  | 'push_notifications'
  | 'mood_insights'
  | 'counsellor_sharing'
  | 'pilot_research'

export interface ChatCard {
  kind: 'crisis' | 'suggestion' | 'proposal'
  title: string
  body: string
  action?: { label: string; to: string }
  proposal?: { summary: string }
  proposal_id?: string
  trusted_contact?: { name: string; phone: string; relationship?: string | null }
}

export interface ChatResponse {
  type: 'reply' | 'crisis'
  reply: string
  companion_action: CompanionAction
  cards: ChatCard[]
}

export interface ChatMessage {
  id: string
  from: 'user' | 'maxi'
  text: string
  cards?: ChatCard[]
  at: string
}

export interface MoodCheckin {
  id: string
  score: 1 | 2 | 3 | 4 | 5
  note?: string
  tags: string[]
  at: string // ISO
}

export interface JournalEntry {
  id: string
  title: string
  body: string
  at: string
}

export interface Reminder {
  id: string
  kind: 'reminder' | 'alarm'
  text: string
  remindAt: string
  repeat: 'none' | 'daily' | 'weekdays' | 'weekly'
  status: 'active' | 'paused' | 'done' | 'missed'
}

export interface Todo {
  id: string
  title: string
  notes?: string
  dueAt?: string
  priority: 'low' | 'normal' | 'high'
  nudges: boolean
  completedAt?: string
}

export interface RoutineStep {
  id: string
  time: string // HH:MM
  text: string
  days: number[] // 0 = Sun
}

export interface Routine {
  id: string
  name: string
  active: boolean
  steps: RoutineStep[]
}

export interface MemoryNote {
  id: string
  note: string
  category: 'preference' | 'routine' | 'stressor' | 'coping'
  at: string
}

export interface VoiceLabel {
  id: string
  label: string
  at: string
}

export interface SharingGrant {
  id: string
  counsellorName: string
  window: '7d' | '30d' | '90d' | 'ongoing'
  grantedAt: string
  revokedAt?: string
}

export interface TrustedContact {
  name: string
  phone: string
  relationship?: string | null
}
