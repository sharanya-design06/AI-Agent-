import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { meApi } from '../../api/auth'
import { errorMessage, fieldErrors } from '../../api/errors'
import { useApp } from '../../store'
import { privacyApi, sharingApi } from '../../api/features'
import { voiceApi } from '../../api/voice'
import { Toggle, Field } from '../../components/Field'
import type { ConsentKey } from '../../types'

const CONSENTS: { key: ConsentKey; label: string; description: string; required?: boolean }[] = [
  {
    key: 'core_processing',
    label: 'Core processing',
    description: 'Store your account and content. Required to have an account.',
    required: true,
  },
  { key: 'ai_chat', label: 'AI chat', description: 'Let Maxi’s AI respond to your messages.' },
  {
    key: 'voice_analysis',
    label: 'Voice analysis',
    description: 'Notice your tone when you tap the mic. Audio is never stored.',
  },
  {
    key: 'push_notifications',
    label: 'Push notifications',
    description: 'Reminders, alarms and routine prompts on this device.',
  },
  {
    key: 'mood_insights',
    label: 'Mood insights',
    description: 'Gentle patterns from your check-ins (needs 14+).',
  },
  {
    key: 'counsellor_sharing',
    label: 'Counsellor sharing',
    description: 'Allow sharing your mood summary with a counsellor you choose.',
  },
  {
    key: 'pilot_research',
    label: 'Pilot research',
    description: 'Anonymised, aggregated numbers only.',
  },
]

const TABS = ['Consents', 'What Maxi learned', 'Sharing', 'My data'] as const

export default function PrivacyCentre() {
  const { t } = useTranslation()
  const app = useApp()
  const { set, setConsent } = app
  const nav = useNavigate()
  const [tab, setTab] = useState<(typeof TABS)[number]>('Consents')
  const [code, setCode] = useState('')
  const [codeErr, setCodeErr] = useState('')
  const [win, setWin] = useState<'7d' | '30d' | '90d' | 'ongoing'>('30d')
  const [delPw, setDelPw] = useState('')
  const [delWord, setDelWord] = useState('')
  const [delErr, setDelErr] = useState('')

  useEffect(() => {
    privacyApi
      .consents()
      .then((rows) => rows.forEach((row) => setConsent(row.key, row.granted)))
      .catch(() => undefined)
    privacyApi
      .memory()
      .then((rows) =>
        set(
          'memory',
          rows.map((row) => ({
            id: row.id,
            category: row.category as 'preference' | 'routine' | 'stressor' | 'coping',
            note: row.note,
            at: row.created_at,
          })),
        ),
      )
      .catch(() => undefined)
    sharingApi
      .list()
      .then((rows) =>
        set(
          'grants',
          rows.map((row) => ({
            id: row.id,
            counsellorName: row.counsellor_name,
            window: row.window,
            grantedAt: row.granted_at,
            revokedAt: row.revoked_at ?? undefined,
          })),
        ),
      )
      .catch(() => undefined)
    voiceApi
      .labels()
      .then((rows) =>
        set(
          'voiceLabels',
          rows.map((row) => ({
            id: row.id,
            label: row.label,
            at: row.created_at,
          })),
        ),
      )
      .catch(() => undefined)
  }, [set, setConsent])

  const addGrant = async () => {
    if (code.trim().length !== 8) {
      setCodeErr(code ? 'Code not found' : 'Enter the 8-character code.')
      return
    }
    try {
      const row = await sharingApi.create(code.trim().toUpperCase(), win)
      app.set('grants', [
        ...app.grants,
        {
          id: row.id,
          counsellorName: row.counsellor_name,
          window: row.window,
          grantedAt: row.granted_at,
        },
      ])
      setCode('')
      setCodeErr('')
    } catch {
      setCodeErr('Code not found')
    }
  }

  const deleteEverything = async () => {
    if (!delPw) {
      setDelErr('Enter your password.')
      return
    }
    if (delWord !== 'DELETE') {
      setDelErr('Type DELETE exactly to confirm.')
      return
    }
    try {
      await meApi.deleteAccount(delPw) // irreversible: rows and the data key are destroyed
      await app.signOut()
      nav('/')
    } catch (err) {
      setDelErr(fieldErrors(err).password ?? errorMessage(err, t))
    }
  }

  const exportData = async () => {
    const data = await privacyApi.export()
    const blob = new Blob(
      [JSON.stringify(data, null, 2)],
      { type: 'application/json' },
    )
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = 'maxi-export.json'
    a.click()
    URL.revokeObjectURL(a.href)
  }

  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <header>
        <h1 className="text-2xl font-extrabold text-maxi-900">Privacy centre 🔐</h1>
        <p className="text-sm text-ink/60">
          Everything Maxi may do, knows, and shares — in one place. Maxi is an AI companion, not a
          doctor or therapist.
        </p>
      </header>

      <div
        role="tablist"
        aria-label="Privacy sections"
        className="flex gap-1 overflow-x-auto rounded-full bg-maxi-100 p-1"
      >
        {TABS.map((t) => (
          <button
            key={t}
            role="tab"
            aria-selected={tab === t}
            onClick={() => setTab(t)}
            className={`whitespace-nowrap rounded-full px-4 py-2 text-sm font-bold transition ${tab === t ? 'bg-white text-maxi-800 shadow-soft' : 'text-ink/60'}`}
          >
            {t}
          </button>
        ))}
      </div>

      {tab === 'Consents' && (
        <section className="card divide-y divide-maxi-100" aria-label="Consents">
          {CONSENTS.map((c) => (
            <Toggle
              key={c.key}
              label={c.label}
              description={c.description}
              required={c.required}
              checked={app.consents[c.key]}
              onChange={(v) => {
                setConsent(c.key, v)
                void privacyApi.setConsent(c.key, v)
              }}
            />
          ))}
          <p className="pt-3 text-xs text-ink/50">
            Withdrawing a consent stops that feature immediately. Your consent history is kept as
            key, state and date only.
          </p>
        </section>
      )}

      {tab === 'What Maxi learned' && (
        <section className="space-y-4" aria-label="What Maxi learned">
          <div className="card">
            <div className="mb-2 flex items-center justify-between">
              <h2 className="font-extrabold text-maxi-800">
                Memory notes ({app.memory.length}/50)
              </h2>
              <button
                className="btn-ghost !min-h-0 !px-3 !py-1 text-xs text-crisis-700"
                onClick={async () => {
                  await privacyApi.clearMemory()
                  app.set('memory', [])
                }}
              >
                Reset all
              </button>
            </div>
            {app.memory.length === 0 ? (
              <p className="text-sm text-ink/50">
                Maxi hasn’t remembered anything. Notes appear here the moment they’re created.
              </p>
            ) : (
              <ul className="divide-y divide-maxi-100">
                {app.memory.map((m) => (
                  <li key={m.id} className="flex items-center gap-3 py-2.5 text-sm">
                    <span className="chip bg-calm-100 text-calm-700">{m.category}</span>
                    <span className="flex-1">{m.note}</span>
                    <button
                      className="btn-ghost !min-h-0 !px-3 !py-1 text-xs text-crisis-700"
                      onClick={async () => {
                        await privacyApi.deleteMemory(m.id)
                        app.set(
                          'memory',
                          app.memory.filter((x) => x.id !== m.id),
                        )
                      }}
                    >
                      Delete
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="card">
            <div className="mb-2 flex items-center justify-between">
              <h2 className="font-extrabold text-maxi-800">What your voice sounded like</h2>
              <button
                className="btn-ghost !min-h-0 !px-3 !py-1 text-xs text-crisis-700"
                onClick={async () => {
                  await voiceApi.clear()
                  app.set('voiceLabels', [])
                }}
              >
                Delete all
              </button>
            </div>
            {app.voiceLabels.length === 0 ? (
              <p className="text-sm text-ink/50">
                No voice labels. They auto-delete after 90 days anyway.
              </p>
            ) : (
              <ul className="divide-y divide-maxi-100">
                {app.voiceLabels.map((v) => (
                  <li key={v.id} className="flex items-center gap-3 py-2.5 text-sm">
                    <span className="chip bg-maxi-100 text-maxi-800">{v.label}</span>
                    <span className="flex-1 text-xs text-ink/50">
                      {new Date(v.at).toLocaleDateString([], { dateStyle: 'medium' })}
                    </span>
                    <button
                      className="btn-ghost !min-h-0 !px-3 !py-1 text-xs text-crisis-700"
                      onClick={async () => {
                        await voiceApi.delete(v.id)
                        app.set(
                          'voiceLabels',
                          app.voiceLabels.filter((x) => x.id !== v.id),
                        )
                      }}
                    >
                      Delete
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>
      )}

      {tab === 'Sharing' && (
        <section className="space-y-4" aria-label="Counsellor sharing">
          <div className="card space-y-3">
            <h2 className="font-extrabold text-maxi-800">Share with a counsellor</h2>
            <p className="text-sm text-ink/60">
              Only your mood summary is shared — never notes, chat or journal. Revoke any time,
              instantly.
            </p>
            <Field
              label="Counsellor share code"
              maxLength={8}
              value={code}
              onChange={(e) => {
                setCode(e.target.value)
                setCodeErr('')
              }}
              error={codeErr}
              placeholder="8 characters"
            />
            <div>
              <label htmlFor="share-window" className="label">
                Share window
              </label>
              <select
                id="share-window"
                className="field"
                value={win}
                onChange={(e) => setWin(e.target.value as typeof win)}
              >
                <option value="7d">Last 7 days</option>
                <option value="30d">Last 30 days</option>
                <option value="90d">Last 90 days</option>
                <option value="ongoing">Ongoing until I revoke</option>
              </select>
            </div>
            <button
              className="btn-primary w-full"
              onClick={() => void addGrant()}
              disabled={!app.consents.counsellor_sharing}
            >
              Share mood summary
            </button>
            {!app.consents.counsellor_sharing && (
              <p className="text-xs font-bold text-crisis-700">
                Turn on “Counsellor sharing” in the Consents tab first.
              </p>
            )}
          </div>

          <div className="card">
            <h2 className="mb-2 font-extrabold text-maxi-800">Active grants</h2>
            {app.grants.filter((g) => !g.revokedAt).length === 0 ? (
              <p className="text-sm text-ink/50">You aren’t sharing with anyone.</p>
            ) : (
              <ul className="divide-y divide-maxi-100">
                {app.grants
                  .filter((g) => !g.revokedAt)
                  .map((g) => (
                    <li key={g.id} className="flex items-center gap-3 py-2.5 text-sm">
                      <div className="flex-1">
                        <p className="font-bold">{g.counsellorName}</p>
                        <p className="text-xs text-ink/50">
                          {g.window === 'ongoing' ? 'Ongoing' : `Window: ${g.window}`} · since{' '}
                          {new Date(g.grantedAt).toLocaleDateString()}
                        </p>
                      </div>
                      <button
                        className="btn-ghost !min-h-0 !px-3 !py-1 text-xs text-crisis-700"
                        onClick={async () => {
                          await sharingApi.revoke(g.id)
                          app.set(
                            'grants',
                            app.grants.map((x) =>
                              x.id === g.id
                                ? { ...x, revokedAt: new Date().toISOString() }
                                : x,
                            ),
                          )
                        }}
                      >
                        Revoke
                      </button>
                    </li>
                  ))}
              </ul>
            )}
          </div>
        </section>
      )}

      {tab === 'My data' && (
        <section className="space-y-4" aria-label="My data">
          <div className="card space-y-3">
            <h2 className="font-extrabold text-maxi-800">Chat retention</h2>
            <p className="text-sm text-ink/60">
              Messages older than this are deleted automatically every night.
            </p>
            <div className="flex gap-2">
              {([7, 30, 90] as const).map((d) => (
                <button
                  key={d}
                  aria-pressed={app.chatRetention === d}
                  onClick={() => app.set('chatRetention', d)}
                  className={`flex-1 rounded-2xl border-2 px-4 py-3 font-bold transition ${app.chatRetention === d ? 'border-maxi-600 bg-maxi-50 text-maxi-800' : 'border-maxi-100 hover:border-maxi-300'}`}
                >
                  {d} days
                </button>
              ))}
            </div>
          </div>

          <div className="card space-y-3">
            <h2 className="font-extrabold text-maxi-800">Export</h2>
            <p className="text-sm text-ink/60">
              Download everything Maxi holds about you as a JSON file.
            </p>
            <button className="btn-secondary w-full" onClick={() => void exportData()}>
              Download my data
            </button>
          </div>

          <div className="card space-y-3 !border-2 !border-crisis-500/30">
            <h2 className="font-extrabold text-crisis-700">Delete everything</h2>
            <p className="text-sm text-ink/60">
              Destroys your account, your encryption key and all of your content.{' '}
              <strong>Irreversible.</strong>
            </p>
            <Field
              label="Your password"
              type="password"
              value={delPw}
              onChange={(e) => {
                setDelPw(e.target.value)
                setDelErr('')
              }}
            />
            <Field
              label='Type "DELETE" to confirm'
              value={delWord}
              onChange={(e) => {
                setDelWord(e.target.value)
                setDelErr('')
              }}
            />
            {delErr && (
              <p className="text-xs font-bold text-crisis-700" aria-live="polite">
                {delErr}
              </p>
            )}
            <button className="btn-danger w-full" onClick={() => void deleteEverything()}>
              Delete everything
            </button>
          </div>
        </section>
      )}
    </div>
  )
}
