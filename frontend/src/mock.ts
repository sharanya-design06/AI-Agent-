import type {
  MoodCheckin,
  JournalEntry,
  Reminder,
  Todo,
  Routine,
  MemoryNote,
  VoiceLabel,
  SharingGrant,
} from './types'

let n = 0
export const uid = () => `id-${Date.now()}-${n++}`

const daysAgo = (d: number, h = 10) => {
  const t = new Date()
  t.setDate(t.getDate() - d)
  t.setHours(h, 15, 0, 0)
  return t.toISOString()
}
const hoursAhead = (h: number) => new Date(Date.now() + h * 3600_000).toISOString()

export const MOOD_TAGS = [
  'exams',
  'assignments',
  'sleep',
  'social',
  'family',
  'money',
  'energy',
  'other',
] as const

export const seedMoods: MoodCheckin[] = Array.from({ length: 24 }, (_, i) => {
  const day = 23 - i
  const base = [3, 2, 4, 3, 5, 4, 3][day % 7]
  return {
    id: uid(),
    score: Math.min(5, Math.max(1, base + (day % 3 === 0 ? -1 : 0))) as MoodCheckin['score'],
    tags: day % 4 === 0 ? ['exams'] : day % 5 === 0 ? ['sleep', 'energy'] : [],
    note: day % 6 === 0 ? 'Long study day, felt drained by evening.' : undefined,
    at: daysAgo(day),
  }
})

export const seedJournal: JournalEntry[] = [
  {
    id: uid(),
    title: 'Before the physics mid-term',
    body: 'Felt jittery all morning but the box breathing before the exam actually helped. Writing this so future me remembers it works.',
    at: daysAgo(2, 21),
  },
  {
    id: uid(),
    title: '',
    body: 'Called home today. Talking to amma always resets my week.',
    at: daysAgo(5, 20),
  },
]

export const seedReminders: Reminder[] = [
  {
    id: uid(),
    kind: 'reminder',
    text: 'Submit the lab record',
    remindAt: hoursAhead(28),
    repeat: 'none',
    status: 'active',
  },
  {
    id: uid(),
    kind: 'alarm',
    text: 'Wake up – 8 am class',
    remindAt: hoursAhead(20),
    repeat: 'weekdays',
    status: 'active',
  },
  {
    id: uid(),
    kind: 'reminder',
    text: 'Drink water',
    remindAt: hoursAhead(2),
    repeat: 'daily',
    status: 'paused',
  },
]

export const seedTodos: Todo[] = [
  {
    id: uid(),
    title: 'Finish DBMS assignment',
    notes: 'Questions 3–5 pending',
    dueAt: hoursAhead(26),
    priority: 'high',
    nudges: true,
  },
  {
    id: uid(),
    title: 'Return library books',
    dueAt: hoursAhead(70),
    priority: 'normal',
    nudges: true,
  },
  { id: uid(), title: 'Plan weekend study group', priority: 'low', nudges: false },
  {
    id: uid(),
    title: 'Email project guide',
    priority: 'normal',
    nudges: false,
    completedAt: daysAgo(1, 17),
  },
]

export const seedRoutines: Routine[] = [
  {
    id: uid(),
    name: 'Morning reset',
    active: true,
    steps: [
      { id: uid(), time: '07:00', text: 'Glass of water + stretch', days: [1, 2, 3, 4, 5] },
      { id: uid(), time: '07:20', text: '3-minute breathing', days: [1, 2, 3, 4, 5] },
      { id: uid(), time: '08:00', text: 'Review today’s plan', days: [1, 2, 3, 4, 5] },
    ],
  },
  {
    id: uid(),
    name: 'Exam-week wind-down',
    active: false,
    steps: [
      {
        id: uid(),
        time: '22:00',
        text: 'Screens off, journal 5 minutes',
        days: [0, 1, 2, 3, 4, 5, 6],
      },
      { id: uid(), time: '22:30', text: 'Lights out', days: [0, 1, 2, 3, 4, 5, 6] },
    ],
  },
]

export const seedMemory: MemoryNote[] = [
  {
    id: uid(),
    note: 'Prefers breathing over grounding when stressed',
    category: 'coping',
    at: daysAgo(4),
  },
  { id: uid(), note: 'Mid-terms run until the 22nd', category: 'stressor', at: daysAgo(6) },
  { id: uid(), note: 'Usually studies late at night', category: 'routine', at: daysAgo(9) },
]

export const seedVoiceLabels: VoiceLabel[] = [
  { id: uid(), label: 'calm', at: daysAgo(1, 19) },
  { id: uid(), label: 'tense', at: daysAgo(3, 22) },
]

export const seedGrants: SharingGrant[] = [
  { id: uid(), counsellorName: 'Ms. Priya N (counsellor)', window: '30d', grantedAt: daysAgo(10) },
]

/* ---- counsellor-side mock ---- */
export const counsellorClients = [
  { grantId: 'g-3F9A', label: 'Client 3F9A', window: '30d', grantedAt: daysAgo(10) },
  { grantId: 'g-A1C4', label: 'Client A1C4', window: 'ongoing', grantedAt: daysAgo(25) },
  { grantId: 'g-77D2', label: 'Client 77D2', window: '7d', grantedAt: daysAgo(3) },
]

/* ---- admin-side mock ---- */
export const adminAccounts = [
  { id: 'u-1041', email: 's****a@college.edu', role: 'user', status: 'active' },
  { id: 'u-1042', email: 'r****j@college.edu', role: 'user', status: 'active' },
  { id: 'u-1038', email: 'k****i@college.edu', role: 'user', status: 'suspended' },
  { id: 'u-0901', email: 'm****d@college.edu', role: 'user', status: 'deactivated' },
  { id: 'c-0012', email: 'p****n@clinic.org', role: 'counsellor', status: 'active' },
  { id: 'a-0001', email: 'o****r@maxi.app', role: 'admin', status: 'active' },
]

export const adminCounsellors = [
  { id: 'c-0012', email: 'priya@clinic.org', name: 'Priya N', status: 'active' },
  { id: 'c-0014', email: 'arun@clinic.org', name: 'Arun V', status: 'invited' },
]

export const adminAudit = [
  { at: daysAgo(0, 9), code: 'login_success', actor: 'u-1041', target: '—' },
  { at: daysAgo(0, 8), code: 'counsellor_view', actor: 'c-0012', target: 'hash:93ab…' },
  { at: daysAgo(1, 16), code: 'consent_changed', actor: 'u-1042', target: '—' },
  { at: daysAgo(1, 11), code: 'account_suspended', actor: 'a-0001', target: 'hash:4f21…' },
  { at: daysAgo(2, 2), code: 'retention_run', actor: 'system', target: '—' },
  { at: daysAgo(2, 14), code: 'tool_rejected', actor: 'system', target: '—' },
]

export const exercises = [
  {
    id: 'ex-box',
    title: 'Box breathing 4-4-4-4',
    kind: 'breathing',
    order: 1,
    active: true,
    version: 3,
  },
  { id: 'ex-478', title: '4-7-8 breathing', kind: 'breathing', order: 2, active: true, version: 2 },
  {
    id: 'ex-simple',
    title: 'Simple 4-6 breathing',
    kind: 'breathing',
    order: 3,
    active: true,
    version: 1,
  },
  {
    id: 'ex-ground',
    title: '5-4-3-2-1 grounding',
    kind: 'grounding',
    order: 4,
    active: true,
    version: 5,
  },
]
