/* eslint-disable react-refresh/only-export-components */
import { createContext, useContext, useMemo, useState, type ReactNode } from 'react'
import type {
  Role,
  ConsentKey,
  CompanionAction,
  MoodCheckin,
  JournalEntry,
  Reminder,
  Todo,
  Routine,
  MemoryNote,
  VoiceLabel,
  SharingGrant,
  TrustedContact,
} from './types'
import {
  seedMoods,
  seedJournal,
  seedReminders,
  seedTodos,
  seedRoutines,
  seedMemory,
  seedVoiceLabels,
  seedGrants,
} from './mock'

interface AppState {
  role: Role
  email: string
  displayName: string
  timeZone: string
  onboardingComplete: boolean
  muted: boolean
  helpOpen: boolean
  companionAction: CompanionAction
  consents: Record<ConsentKey, boolean>
  trustedContact: TrustedContact | null
  moods: MoodCheckin[]
  journal: JournalEntry[]
  reminders: Reminder[]
  todos: Todo[]
  routines: Routine[]
  memory: MemoryNote[]
  voiceLabels: VoiceLabel[]
  grants: SharingGrant[]
  chatRetention: 7 | 30 | 90
}

interface AppApi extends AppState {
  login: (email: string) => Role
  logout: () => void
  set: <K extends keyof AppState>(key: K, value: AppState[K]) => void
  setConsent: (key: ConsentKey, value: boolean) => void
  finishOnboarding: () => void
}

const defaultConsents: Record<ConsentKey, boolean> = {
  core_processing: true,
  ai_chat: true,
  voice_analysis: true,
  push_notifications: false,
  mood_insights: true,
  counsellor_sharing: true,
  pilot_research: false,
}

const AppCtx = createContext<AppApi | null>(null)

export function AppProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AppState>({
    role: 'guest',
    email: '',
    displayName: 'Sharanya',
    timeZone: 'Asia/Kolkata',
    onboardingComplete: true,
    muted: false,
    helpOpen: false,
    companionAction: 'idle',
    consents: defaultConsents,
    trustedContact: { name: 'Amma', phone: '+919876543210', relationship: 'Mother' },
    moods: seedMoods,
    journal: seedJournal,
    reminders: seedReminders,
    todos: seedTodos,
    routines: seedRoutines,
    memory: seedMemory,
    voiceLabels: seedVoiceLabels,
    grants: seedGrants,
    chatRetention: 30,
  })

  const api = useMemo<AppApi>(
    () => ({
      ...state,
      set: (key, value) => setState((s) => ({ ...s, [key]: value })),
      setConsent: (key, value) =>
        setState((s) => ({ ...s, consents: { ...s.consents, [key]: value } })),
      login: (email) => {
        const e = email.toLowerCase()
        const role: Role = e.includes('admin')
          ? 'admin'
          : e.includes('coun')
            ? 'counsellor'
            : 'user'
        setState((s) => ({ ...s, role, email }))
        return role
      },
      logout: () => setState((s) => ({ ...s, role: 'guest', email: '', helpOpen: false })),
      finishOnboarding: () => setState((s) => ({ ...s, onboardingComplete: true })),
    }),
    [state],
  )

  return <AppCtx.Provider value={api}>{children}</AppCtx.Provider>
}

export function useApp(): AppApi {
  const ctx = useContext(AppCtx)
  if (!ctx) throw new Error('useApp must be used inside <AppProvider>')
  return ctx
}
