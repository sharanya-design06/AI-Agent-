import { api } from './client'
import type { ChatMessage, ChatResponse } from '../types'

export interface ChatMessageOut {
  id: string
  role: 'user' | 'assistant'
  content: string
  created_at: string
}

export const chatApi = {
  send: (content: string, client_msg_id: string) =>
    api.post<ChatResponse>('/chat/messages', { content, client_msg_id }),
  list: (limit = 30) => api.get<ChatMessageOut[]>(`/chat/messages?limit=${limit}`),
  delete: (id: string) => api.delete<{ message: string }>(`/chat/messages/${id}`),
  clear: () => api.delete<{ message: string }>('/chat/messages'),
  confirmProposal: (id: string) =>
    api.post<Record<string, unknown>>(`/chat/proposals/${id}/confirm`),
  dismissProposal: (id: string) =>
    api.post<{ message: string }>(`/chat/proposals/${id}/dismiss`),
}

export function toChatMessage(row: ChatMessageOut): ChatMessage {
  return {
    id: row.id,
    from: row.role === 'assistant' ? 'maxi' : 'user',
    text: row.content,
    at: row.created_at,
  }
}
