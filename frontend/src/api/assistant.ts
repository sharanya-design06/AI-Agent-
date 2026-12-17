import { api } from './client'

export interface ReminderOut {
  id: string
  kind: 'reminder' | 'alarm'
  text: string
  remind_at: string
  repeat: 'none' | 'daily' | 'weekdays' | 'weekly'
  next_fire_at: string
  status: 'active' | 'paused' | 'done'
}

export interface TodoOut {
  id: string
  title: string
  notes: string | null
  due_at: string | null
  priority: 'low' | 'normal' | 'high'
  nudges_on: boolean
  completed_at: string | null
}

export interface RoutineOut {
  id: string
  name: string
  active: boolean
  steps: {
    id: string
    time_of_day: string
    text: string
    days: number[]
    position: number
    next_fire_at: string
  }[]
}

export const assistantApi = {
  parseReminder: (text: string) =>
    api.post<Omit<ReminderOut, 'id' | 'next_fire_at' | 'status'>>('/reminders/parse', { text }),
  createReminder: (body: {
    kind: 'reminder' | 'alarm'
    text: string
    remind_at: string
    repeat: 'none' | 'daily' | 'weekdays' | 'weekly'
  }) => api.post<ReminderOut>('/reminders', body),
  reminders: () => api.get<ReminderOut[]>('/reminders'),
  updateReminder: (id: string, body: {
    kind: 'reminder' | 'alarm'
    text: string
    remind_at: string
    repeat: 'none' | 'daily' | 'weekdays' | 'weekly'
  }) => api.put<ReminderOut>(`/reminders/${id}`, body),
  deleteReminder: (id: string) =>
    api.delete<{ message: string }>(`/reminders/${id}`),
  pauseReminder: (id: string) =>
    api.post<{ message: string }>(`/reminders/${id}/pause`, {}),
  snoozeReminder: (id: string, minutes: 5 | 10) =>
    api.post<{ message: string }>(`/reminders/${id}/snooze`, { minutes }),
  dismissReminder: (id: string) =>
    api.post<{ message: string }>(`/reminders/${id}/dismiss`, {}),
  createTodo: (body: {
    title: string
    notes?: string
    due_at?: string
    priority: 'low' | 'normal' | 'high'
    nudges_on: boolean
  }) => api.post<TodoOut>('/todos', body),
  todos: () => api.get<TodoOut[]>('/todos'),
  updateTodo: (id: string, body: {
    title: string
    notes?: string
    due_at?: string
    priority: 'low' | 'normal' | 'high'
    nudges_on: boolean
  }) => api.put<TodoOut>(`/todos/${id}`, body),
  completeTodo: (id: string) =>
    api.post<{ message: string }>(`/todos/${id}/complete`, {}),
  reopenTodo: (id: string) =>
    api.post<{ message: string }>(`/todos/${id}/reopen`, {}),
  deleteTodo: (id: string) => api.delete<{ message: string }>(`/todos/${id}`),
  createRoutine: (body: {
    name: string
    active: boolean
    steps: { time_of_day: string; text: string; days: number[] }[]
  }) => api.post<RoutineOut>('/routines', body),
  routines: () => api.get<RoutineOut[]>('/routines'),
  updateRoutine: (id: string, body: {
    name: string
    active: boolean
    steps: { time_of_day: string; text: string; days: number[] }[]
  }) => api.put<RoutineOut>(`/routines/${id}`, body),
  deleteRoutine: (id: string) =>
    api.delete<{ message: string }>(`/routines/${id}`),
  subscribePush: (subscription: {
    endpoint: string
    p256dh: string
    auth: string
  }) => api.post<{ message: string }>('/push/subscribe', subscription),
  publicKey: () => api.get<{ public_key: string }>('/push/public-key'),
}
