/* eslint-disable react-refresh/only-export-components */
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react'
import { setSessionExpiredHandler } from './api/client'
import { authApi, meApi, type Me } from './api/auth'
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

/** Where a staff member is in the password -> TOTP login (their session starts only after TOTP). */
export type MfaStage = 'verify' | 'setup' | null

interface AppState {
  /** False until the first GET /me has answered, so guards do not redirect on a page reload. */
  authReady: boolean
  /** Set when a session ended because it expired, so /login can say so. */
  sessionExpired: boolean
  mfa: MfaStage
  role: Role
  status: string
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
  /** Re-read the signed-in account from the server; null means nobody is signed in. */
  refreshMe: () => Promise<Me | null>
  signOut: () => Promise<void>
  set: <K extends keyof AppState>(key: K, value: AppState[K]) => void
  setConsent: (key: ConsentKey, value: boolean) => void
}

const defaultConsents: Record<ConsentKey, boolean> = {
  core_processing: true,
  ai_chat: false,
  voice_analysis: false,
  push_notifications: false,
  mood_insights: false,
  counsellor_sharing: false,
  pilot_research: false,
}

const AppCtx = createContext<AppApi | null>(null)

export function AppProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AppState>({
    authReady: false,
    sessionExpired: false,
    mfa: null,
    role: 'guest',
    status: '',
    email: '',
    displayName: '',
    timeZone: 'Asia/Kolkata',
    onboardingComplete: false,
    muted: false,
    helpOpen: false,
    companionAction: 'idle',
    consents: defaultConsents,
    trustedContact: null,
    moods: [],
    journal: [],
    reminders: [],
    todos: [],
    routines: [],
    memory: [],
    voiceLabels: [],
    grants: [],
    chatRetention: 30,
  })

  const applyMe = useCallback((me: Me) => {
    setState((s) => ({
      ...s,
      role: me.role,
      status: me.status,
      email: me.email,
      mfa: null,
      sessionExpired: false,
      displayName: me.profile?.display_name ?? '',
      timeZone: me.profile?.timezone ?? s.timeZone,
      onboardingComplete: me.profile?.onboarding_complete ?? true,
      chatRetention:
        (me.profile?.chat_retention_days as 7 | 30 | 90 | undefined) ?? s.chatRetention,
    }))
  }, [])

  const clearMe = useCallback(() => {
    setState((s) => ({ ...s, role: 'guest', status: '', email: '' }))
  }, [])

  const refreshMe = useCallback(async (): Promise<Me | null> => {
    try {
      const me = await meApi.get()
      applyMe(me)
      return me
    } catch {
      clearMe()
      return null
    }
  }, [applyMe, clearMe])

  const signOut = useCallback(async () => {
    try {
      await authApi.logout()
    } catch {
      /* the cookies are cleared server-side; either way this browser is signed out locally */
    }
    setState((s) => ({ ...s, role: 'guest', status: '', email: '', mfa: null, helpOpen: false }))
  }, [])

  const set = useCallback(<K extends keyof AppState,>(key: K, value: AppState[K]) => {
    setState((s) => ({ ...s, [key]: value }))
  }, [])

  const setConsent = useCallback((key: ConsentKey, value: boolean) => {
    setState((s) => ({ ...s, consents: { ...s.consents, [key]: value } }))
  }, [])

  useEffect(() => {
    setSessionExpiredHandler(() =>
      setState((s) => ({ ...s, role: 'guest', status: '', email: '', sessionExpired: true })),
    )
    meApi
      .get()
      .then(applyMe, clearMe)
      .finally(() => setState((s) => ({ ...s, authReady: true })))
    return () => setSessionExpiredHandler(null)
  }, [applyMe, clearMe])

  const api = useMemo<AppApi>(
    () => ({
      ...state,
      refreshMe,
      signOut,
      set,
      setConsent,
    }),
    [state, refreshMe, signOut, set, setConsent],
  )

  return <AppCtx.Provider value={api}>{children}</AppCtx.Provider>
}

export function useApp(): AppApi {
  const ctx = useContext(AppCtx)
  if (!ctx) throw new Error('useApp must be used inside <AppProvider>')
  return ctx
}
