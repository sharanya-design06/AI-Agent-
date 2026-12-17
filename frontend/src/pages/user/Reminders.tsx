import { useEffect, useState, type FormEvent } from 'react'
import { useApp } from '../../store'
import type { Reminder } from '../../types'
import { Field } from '../../components/Field'
import { assistantApi } from '../../api/assistant'

const REPEATS: Reminder['repeat'][] = ['none', 'daily', 'weekdays', 'weekly']

const fmt = (iso: string) =>
  new Date(iso).toLocaleString([], {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  })

export default function Reminders() {
  const { reminders, set } = useApp()
  const [phrase, setPhrase] = useState('')
  const [parsed, setParsed] = useState<Partial<Reminder> | null>(null)
  const [parseErr, setParseErr] = useState('')
  const [showForm, setShowForm] = useState(false)
  const [editing, setEditing] = useState<Reminder | null>(null)
  const [form, setForm] = useState({
    text: '',
    kind: 'reminder' as Reminder['kind'],
    date: '',
    time: '',
    repeat: 'none' as Reminder['repeat'],
  })

  useEffect(() => {
    assistantApi
      .reminders()
      .then((rows) =>
        set(
          'reminders',
          rows.map((row) => ({
            id: row.id,
            kind: row.kind,
            text: row.text,
            remindAt: row.remind_at,
            repeat: row.repeat,
            status: row.status,
          })),
        ),
      )
      .catch(() => undefined)
  }, [set])

  const tryParse = async () => {
    try {
      const p = await assistantApi.parseReminder(phrase)
      setParsed({
        kind: p.kind,
        text: p.text,
        remindAt: p.remind_at,
        repeat: p.repeat,
      })
      setParseErr('')
    } catch {
      setParsed(null)
      setParseErr('I couldn’t understand the time. Please pick a date and time.')
      setForm((f) => ({ ...f, text: phrase }))
      setShowForm(true)
    }
  }

  const confirmParsed = async () => {
    if (!parsed) return
    const row = await assistantApi.createReminder({
      kind: parsed.kind ?? 'reminder',
      text: parsed.text ?? '',
      remind_at: parsed.remindAt ?? new Date().toISOString(),
      repeat: parsed.repeat ?? 'none',
    })
    set('reminders', [
      ...reminders,
      {
        id: row.id,
        kind: row.kind,
        text: row.text,
        remindAt: row.remind_at,
        repeat: row.repeat,
        status: row.status,
      },
    ])
    setParsed(null)
    setPhrase('')
  }

  const openEdit = (r: Reminder) => {
    const d = new Date(r.remindAt)
    setEditing(r)
    setForm({
      text: r.text,
      kind: r.kind,
      repeat: r.repeat,
      date: d.toISOString().slice(0, 10),
      time: d.toTimeString().slice(0, 5),
    })
    setShowForm(true)
  }

  const saveForm = async (e: FormEvent) => {
    e.preventDefault()
    if (!form.text.trim() || !form.date || !form.time) return
    const remindAt = new Date(`${form.date}T${form.time}`).toISOString()
    const body = {
      kind: form.kind,
      text: form.text.trim(),
      remind_at: remindAt,
      repeat: form.repeat,
    }
    if (editing) {
      const row = await assistantApi.updateReminder(editing.id, body)
      set(
        'reminders',
        reminders.map((r) =>
          r.id === editing.id
            ? {
                ...r,
                kind: row.kind,
                text: row.text,
                remindAt: row.remind_at,
                repeat: row.repeat,
              }
            : r,
        ),
      )
    } else {
      const row = await assistantApi.createReminder(body)
      set('reminders', [
        ...reminders,
        {
          id: row.id,
          kind: form.kind,
          text: form.text.trim(),
          remindAt,
          repeat: form.repeat,
          status: 'active',
        },
      ])
    }
    setShowForm(false)
    setEditing(null)
    setForm({ text: '', kind: 'reminder', date: '', time: '', repeat: 'none' })
  }

  const toggle = async (r: Reminder) => {
    await assistantApi.pauseReminder(r.id)
    set(
      'reminders',
      reminders.map((x) =>
        x.id === r.id ? { ...x, status: x.status === 'paused' ? 'active' : 'paused' } : x,
      ),
    )
  }
  const remove = async (id: string) => {
    await assistantApi.deleteReminder(id)
    set(
      'reminders',
      reminders.filter((r) => r.id !== id),
    )
  }

  const active = reminders
    .filter((r) => r.status !== 'done')
    .sort((a, b) => a.remindAt.localeCompare(b.remindAt))

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <header>
        <h1 className="text-2xl font-extrabold text-maxi-900">Reminders & alarms ⏰</h1>
        <p className="text-sm text-ink/60">
          Type it like you’d say it — Maxi figures out the rest.
        </p>
      </header>

      {/* quick add */}
      <div className="card space-y-3">
        <label htmlFor="quick-add" className="label">
          Quick add
        </label>
        <div className="flex gap-2">
          <input
            id="quick-add"
            className="field flex-1"
            placeholder='e.g. "remind me to submit the lab record tomorrow at 6 pm"'
            value={phrase}
            onChange={(e) => {
              setPhrase(e.target.value)
              setParseErr('')
            }}
            onKeyDown={(e) => e.key === 'Enter' && void tryParse()}
          />
          <button
            className="btn-primary shrink-0"
            onClick={() => void tryParse()}
            disabled={!phrase.trim()}
          >
            Parse
          </button>
        </div>
        {parseErr && (
          <p aria-live="polite" className="text-sm font-bold text-crisis-700">
            {parseErr}
          </p>
        )}
        {parsed && (
          <div aria-live="polite" className="rounded-2xl bg-maxi-50 p-4">
            <p className="text-sm font-bold text-maxi-800">Does this look right?</p>
            <p className="mt-1 text-sm">
              {parsed.kind === 'alarm' ? '⏰ Alarm' : '🔔 Reminder'} · “{parsed.text}” ·{' '}
              {fmt(parsed.remindAt!)} · repeat: {parsed.repeat}
            </p>
            <div className="mt-3 flex gap-2">
              <button className="btn-primary" onClick={() => void confirmParsed()}>
                Confirm
              </button>
              <button className="btn-ghost" onClick={() => setParsed(null)}>
                Cancel
              </button>
            </div>
          </div>
        )}
        <button
          className="link text-sm"
          onClick={() => {
            setEditing(null)
            setShowForm((s) => !s)
          }}
        >
          {showForm ? 'Hide the full form' : 'Or use the full form'}
        </button>

        {showForm && (
          <form
            onSubmit={(event) => void saveForm(event)}
            className="space-y-3 rounded-2xl bg-maxi-50 p-4"
          >
            <Field
              label="Text"
              maxLength={200}
              value={form.text}
              onChange={(e) => setForm((f) => ({ ...f, text: e.target.value }))}
            />
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="r-kind" className="label">
                  Kind
                </label>
                <select
                  id="r-kind"
                  className="field"
                  value={form.kind}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, kind: e.target.value as Reminder['kind'] }))
                  }
                >
                  <option value="reminder">Reminder</option>
                  <option value="alarm">Alarm</option>
                </select>
              </div>
              <div>
                <label htmlFor="r-repeat" className="label">
                  Repeat
                </label>
                <select
                  id="r-repeat"
                  className="field"
                  value={form.repeat}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, repeat: e.target.value as Reminder['repeat'] }))
                  }
                >
                  {REPEATS.map((r) => (
                    <option key={r} value={r}>
                      {r}
                    </option>
                  ))}
                </select>
              </div>
              <Field
                label="Date"
                type="date"
                value={form.date}
                onChange={(e) => setForm((f) => ({ ...f, date: e.target.value }))}
              />
              <Field
                label="Time"
                type="time"
                value={form.time}
                onChange={(e) => setForm((f) => ({ ...f, time: e.target.value }))}
              />
            </div>
            <button type="submit" className="btn-primary w-full">
              {editing ? 'Save changes' : 'Save'}
            </button>
          </form>
        )}
      </div>

      {/* list */}
      <section aria-label="Your reminders">
        {active.length === 0 ? (
          <div className="card py-10 text-center text-ink/60">
            No reminders yet. Add your first one above 👆
          </div>
        ) : (
          <ul className="space-y-2">
            {active.map((r) => (
              <li
                key={r.id}
                className={`card flex flex-wrap items-center gap-3 !p-4 ${r.status === 'paused' ? 'opacity-60' : ''}`}
              >
                <span className="text-xl" aria-hidden="true">
                  {r.kind === 'alarm' ? '⏰' : '🔔'}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="font-bold">{r.text}</p>
                  <p className="text-xs text-ink/50">
                    {fmt(r.remindAt)}
                    {r.repeat !== 'none' && ` · repeats ${r.repeat}`}
                    {r.status === 'paused' && ' · paused'}
                  </p>
                </div>
                <div className="flex gap-1">
                  <button
                    className="btn-ghost !min-h-0 !px-3 !py-1 text-xs"
                    onClick={() => void toggle(r)}
                  >
                    {r.status === 'paused' ? 'Resume' : 'Pause'}
                  </button>
                  <button
                    className="btn-ghost !min-h-0 !px-3 !py-1 text-xs"
                    onClick={() => openEdit(r)}
                  >
                    Edit
                  </button>
                  <button
                    className="btn-ghost !min-h-0 !px-3 !py-1 text-xs text-crisis-700"
                    onClick={() => void remove(r.id)}
                  >
                    Delete
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  )
}
