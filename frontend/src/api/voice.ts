import { api } from './client'

export interface VoiceLabelOut {
  id: string
  label: string
  created_at: string
}

export const voiceApi = {
  analyze: (blob: Blob) => {
    const form = new FormData()
    form.append('file', blob, 'recording')
    return api.post<{ label: string; created_at: string }>('/voice/analyze', form)
  },
  labels: () => api.get<VoiceLabelOut[]>('/voice/labels'),
  delete: (id: string) => api.delete<{ message: string }>(`/voice/labels/${id}`),
  clear: () => api.delete<{ message: string }>('/voice/labels'),
}
