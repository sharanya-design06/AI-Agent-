import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import Companion from '../../companion/Companion'
import { useApp } from '../../store'
import { uid } from '../../mock'
import { ApiRequestError } from '../../api/client'
import { chatApi, toChatMessage } from '../../api/chat'
import { voiceApi } from '../../api/voice'
import type { ChatCard, ChatMessage, TrustedContact } from '../../types'
import MoodCheckinDialog from './MoodCheckinDialog'

function CrisisCard({ contact }: { contact?: TrustedContact | null }) {
  return (
    <div role="alert" className="rounded-3xl border-2 border-crisis-500 bg-crisis-50 p-4">
      <p className="font-extrabold text-crisis-700">
        You matter, and help is available right now 💜
      </p>
      <p className="mt-1 text-sm text-ink/80">
        It sounds like you’re going through something really hard. Please reach out — you don’t have
        to handle this alone.
      </p>
      <div className="mt-3 grid gap-2 sm:grid-cols-2">
        <a href="tel:14416" className="btn-danger">
          Call Tele-MANAS 14416
        </a>
        <a href="tel:112" className="btn-danger">
          Call 112
        </a>
        {contact && (
          <a href={`tel:${contact.phone}`} className="btn-secondary">
            Call {contact.name}
          </a>
        )}
        <Link to="/coping/grounding" className="btn-calm">
          Try grounding together
        </Link>
      </div>
      <p className="mt-2 text-xs text-ink/50">
        This message was not stored and was not sent to the AI.
      </p>
    </div>
  )
}

function Bubble({ m }: { m: ChatMessage }) {
  const [resolved, setResolved] = useState<string | null>(null)
  return (
    <div className={`flex ${m.from === 'user' ? 'justify-end' : 'justify-start'}`}>
      <div className={`max-w-[85%] space-y-2 ${m.from === 'user' ? 'items-end' : ''}`}>
        {m.text && (
          <p
            className={`rounded-3xl px-4 py-2.5 text-sm leading-relaxed ${
              m.from === 'user'
                ? 'rounded-br-md bg-maxi-600 text-white'
                : 'rounded-bl-md bg-white shadow-soft'
            }`}
          >
            {m.text}
          </p>
        )}
        {m.cards?.map((c, i) => (
          <div key={i}>
            {c.kind === 'crisis' && <CrisisCard contact={c.trusted_contact} />}
            {c.kind === 'suggestion' && (
              <div className="rounded-3xl border-2 border-calm-200 bg-calm-50 p-4">
                <p className="font-bold text-calm-700">{c.title}</p>
                <p className="mt-0.5 text-sm text-ink/70">{c.body}</p>
                {c.action && (
                  <Link to={c.action.to} className="btn-calm mt-3">
                    {c.action.label}
                  </Link>
                )}
              </div>
            )}
            {c.kind === 'proposal' && (
              <div className="rounded-3xl border-2 border-maxi-200 bg-maxi-50 p-4">
                <p className="font-bold text-maxi-800">{c.title}</p>
                <p className="mt-0.5 text-sm text-ink/70">{c.proposal?.summary}</p>
                {resolved ? (
                  <p className="mt-3 text-sm font-bold text-calm-700" aria-live="polite">
                    {resolved}
                  </p>
                ) : (
                  <div className="mt-3 flex gap-2">
                    <button
                      className="btn-primary flex-1"
                      onClick={async () => {
                        if (!c.proposal_id) return
                        try {
                          await chatApi.confirmProposal(c.proposal_id)
                          setResolved('✓ Action completed')
                        } catch {
                          setResolved('Could not complete this action.')
                        }
                      }}
                    >
                      Confirm
                    </button>
                    <button
                      className="btn-ghost flex-1"
                      onClick={async () => {
                        if (!c.proposal_id) return
                        try {
                          await chatApi.dismissProposal(c.proposal_id)
                          setResolved('Dismissed')
                        } catch {
                          setResolved('Could not dismiss this action.')
                        }
                      }}
                    >
                      Dismiss
                    </button>
                  </div>
                )}
                <p className="mt-2 text-xs text-ink/50">
                  Nothing is saved until you confirm. Expires in 24 h.
                </p>
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  )
}

export default function Home() {
  const { consents, reminders, todos, companionAction, set, displayName, muted } = useApp()
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: uid(),
      from: 'maxi',
      at: new Date().toISOString(),
      text: `Hey ${displayName || 'there'} 👋 I’m here. How is your day going?`,
    },
  ])
  const [input, setInput] = useState('')
  const [pending, setPending] = useState(false)
  const [recording, setRecording] = useState(false)
  const [voiceNote, setVoiceNote] = useState('')
  const mediaRecorderRef = useRef<MediaRecorder | null>(null)
  const recordingChunksRef = useRef<Blob[]>([])
  const recordingTimerRef = useRef<number | null>(null)
  const [showCheckin, setShowCheckin] = useState(false)
  const [moodPromptDismissed, setMoodPromptDismissed] = useState(false)
  const endRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    chatApi
      .list()
      .then((rows) => setMessages((current) => [...current, ...rows.map(toChatMessage)]))
      .catch(() => undefined)
  }, [])

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
  }, [messages, pending])

  // listen while typing
  useEffect(() => {
    if (pending) return
    if (input) {
      set('companionAction', 'listen')
      const t = setTimeout(() => set('companionAction', 'idle'), 3000)
      return () => clearTimeout(t)
    }
  }, [input, pending, set])

  const send = async () => {
    const text = input.trim()
    if (!text || pending) return
    setMessages((ms) => [...ms, { id: uid(), from: 'user', text, at: new Date().toISOString() }])
    setInput('')
    setPending(true)
    set('companionAction', 'think')
    try {
      const response = await chatApi.send(text, uid())
      setMessages((ms) => [
        ...ms,
        {
          id: uid(),
          from: 'maxi',
          at: new Date().toISOString(),
          text: response.reply,
          cards: response.cards as ChatCard[],
        },
      ])
      set('companionAction', response.companion_action)
    } catch (error) {
      const message =
        error instanceof ApiRequestError && error.code === 'CONSENT_REQUIRED'
          ? 'AI chat is switched off. Turn it on in the Privacy centre.'
          : 'I’m sorry, I’m having trouble responding right now. Please try again.'
      setMessages((ms) => [
        ...ms,
        { id: uid(), from: 'maxi', at: new Date().toISOString(), text: message },
      ])
      set('companionAction', 'comfort')
    } finally {
      setPending(false)
    }
  }

  const stopRecording = () => {
    const recorder = mediaRecorderRef.current
    if (recorder && recorder.state !== 'inactive') recorder.stop()
    if (recordingTimerRef.current !== null) {
      window.clearTimeout(recordingTimerRef.current)
      recordingTimerRef.current = null
    }
    setRecording(false)
  }

  const toggleMic = async () => {
    if (recording) {
      stopRecording()
      return
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      const recorder = new MediaRecorder(stream)
      recordingChunksRef.current = []
      mediaRecorderRef.current = recorder
      recorder.ondataavailable = (event) => {
        if (event.data.size) recordingChunksRef.current.push(event.data)
      }
      recorder.onstop = async () => {
        stream.getTracks().forEach((track) => track.stop())
        const blob = new Blob(recordingChunksRef.current, { type: recorder.mimeType })
        recordingChunksRef.current = []
        try {
          const result = await voiceApi.analyze(blob)
          setVoiceNote(
            result.label === 'stressed'
              ? 'Your voice sounded a little tense. Want to try some breathing?'
              : `Your voice sounded ${result.label}.`,
          )
          set('companionAction', 'comfort')
        } catch {
          setVoiceNote('I could not analyse that recording. Please try again.')
        }
      }
      recorder.start()
      setRecording(true)
      setVoiceNote('')
      set('companionAction', 'listen')
      recordingTimerRef.current = window.setTimeout(stopRecording, 15_000)
    } catch {
      setVoiceNote('Microphone access was not available.')
    }
  }

  const todayReminders = reminders.filter((r) => r.status === 'active').slice(0, 3)
  const openTodos = todos.filter((t) => !t.completedAt).slice(0, 3)

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
      {/* chat column */}
      <section aria-label="Chat with Maxi" className="flex min-h-[70vh] flex-col">
        <div className="flex items-center justify-center rounded-t-3xl bg-gradient-to-b from-maxi-100 to-transparent pb-2 pt-4">
          <Companion action={companionAction} size={128} muted={muted} />
        </div>

        <p className="mb-3 rounded-2xl bg-maxi-100 px-4 py-1.5 text-center text-xs font-bold text-maxi-800">
          You’re chatting with an AI companion — not a doctor or therapist.
        </p>

        {!consents.ai_chat && (
          <div className="mb-3 rounded-2xl bg-amber-50 px-4 py-3 text-sm">
            AI chat is switched off. Turn it on in the{' '}
            <Link to="/privacy-centre" className="link">
              Privacy centre
            </Link>{' '}
            — everything else keeps working meanwhile.
          </div>
        )}

        <div aria-live="polite" className="flex-1 space-y-3 overflow-y-auto pb-3">
          {messages.map((m) => (
            <Bubble key={m.id} m={m} />
          ))}
          {pending && (
            <div className="flex items-center gap-1.5 pl-2" aria-label="Maxi is thinking">
              {[0, 1, 2].map((i) => (
                <span
                  key={i}
                  className="maxi-thinking-dot size-2 rounded-full bg-maxi-400"
                  style={{ animationDelay: `${i * 0.2}s` }}
                />
              ))}
            </div>
          )}
          {voiceNote && (
            <div className="rounded-3xl border-2 border-calm-200 bg-calm-50 p-4 text-sm">
              🎙️ {voiceNote}{' '}
              <Link to="/coping/breathing" className="link">
                Start breathing
              </Link>
              <p className="mt-1 text-xs text-ink/50">
                Audio is analysed in memory only, never stored. This label is listed in your Privacy
                centre.
              </p>
            </div>
          )}
          <div ref={endRef} />
        </div>

        {/* composer */}
        <div className="sticky bottom-0 rounded-3xl bg-white p-3 shadow-lift">
          <div className="flex items-end gap-2">
            <button
              type="button"
              className="btn-ghost shrink-0"
              aria-pressed={muted}
              onClick={() => set('muted', !muted)}
            >
              {muted ? 'Unmute' : 'Mute'}
            </button>
            {consents.voice_analysis && (
              <button
                onClick={() => void toggleMic()}
                aria-pressed={recording}
                aria-label={recording ? 'Stop recording (max 15 s)' : 'Record a short voice note'}
                className={`btn size-11 !min-h-0 shrink-0 !p-0 text-lg ${recording ? 'animate-pulse bg-crisis-500 text-white' : 'bg-maxi-100 text-maxi-700 hover:bg-maxi-200'}`}
              >
                🎙️
              </button>
            )}
            <label htmlFor="chat-input" className="sr-only">
              Message Maxi
            </label>
            <textarea
              id="chat-input"
              rows={1}
              maxLength={2000}
              className="field max-h-32 min-h-11 flex-1 resize-none !rounded-2xl"
              placeholder={consents.ai_chat ? 'Tell Maxi what’s on your mind…' : 'AI chat is off'}
              disabled={!consents.ai_chat}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault()
                  send()
                }
              }}
            />
            <button
              onClick={send}
              disabled={!input.trim() || pending || !consents.ai_chat}
              className="btn-primary shrink-0"
            >
              Send
            </button>
          </div>
          {recording && (
            <p className="mt-1.5 text-xs font-bold text-crisis-700" aria-live="polite">
              Recording… tap the mic again to stop (max 15 s)
            </p>
          )}
        </div>
      </section>

      {/* side column */}
      <aside className="space-y-4">
        {!moodPromptDismissed && (
          <div className="card !bg-gradient-to-br !from-maxi-50 !to-calm-50">
            <p className="font-extrabold text-maxi-900">Daily check-in 🌤️</p>
            <p className="mt-0.5 text-sm text-ink/70">Ten seconds for future you.</p>
            <div className="mt-3 flex gap-2">
              <button className="btn-primary flex-1" onClick={() => setShowCheckin(true)}>
                Check in
              </button>
              <button className="btn-ghost" onClick={() => setMoodPromptDismissed(true)}>
                Later
              </button>
            </div>
          </div>
        )}

        <nav aria-label="Quick actions" className="grid grid-cols-2 gap-2">
          <button onClick={() => setShowCheckin(true)} className="btn-secondary">
            😊 Check in
          </button>
          <Link to="/coping/breathing" className="btn-secondary">
            🫁 Breathe
          </Link>
          <Link to="/coping/grounding" className="btn-secondary">
            🌱 Ground
          </Link>
          <Link to="/journal/new" className="btn-secondary">
            📓 Journal
          </Link>
        </nav>

        <div className="card">
          <div className="mb-2 flex items-center justify-between">
            <h2 className="font-extrabold text-maxi-800">Today’s reminders</h2>
            <Link to="/assistant/reminders" className="link text-xs">
              All →
            </Link>
          </div>
          {todayReminders.length === 0 ? (
            <p className="text-sm text-ink/50">Nothing scheduled. Enjoy the quiet 🙂</p>
          ) : (
            <ul className="space-y-2 text-sm">
              {todayReminders.map((r) => (
                <li key={r.id} className="flex items-center gap-2">
                  <span aria-hidden="true">{r.kind === 'alarm' ? '⏰' : '🔔'}</span>
                  <span className="flex-1">{r.text}</span>
                  <span className="text-xs text-ink/50">
                    {new Date(r.remindAt).toLocaleTimeString([], {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="card">
          <div className="mb-2 flex items-center justify-between">
            <h2 className="font-extrabold text-maxi-800">Open to-dos</h2>
            <Link to="/assistant/todos" className="link text-xs">
              All →
            </Link>
          </div>
          {openTodos.length === 0 ? (
            <p className="text-sm text-ink/50">All clear! 🎉</p>
          ) : (
            <ul className="space-y-2 text-sm">
              {openTodos.map((t) => (
                <li key={t.id} className="flex items-center gap-2">
                  <span
                    className={`size-2 shrink-0 rounded-full ${t.priority === 'high' ? 'bg-crisis-500' : t.priority === 'normal' ? 'bg-maxi-400' : 'bg-ink/30'}`}
                  />
                  <span className="flex-1">{t.title}</span>
                  {t.dueAt && (
                    <span className="text-xs text-ink/50">
                      {new Date(t.dueAt).toLocaleDateString([], { day: 'numeric', month: 'short' })}
                    </span>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      </aside>

      {showCheckin && (
        <MoodCheckinDialog
          onClose={() => setShowCheckin(false)}
          onSaved={(m) =>
            set(
              'companionAction',
              m.score <= 2 ? 'comfort' : m.score === 3 ? 'encourage' : 'celebrate',
            )
          }
        />
      )}
    </div>
  )
}
