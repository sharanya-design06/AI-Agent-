import { useEffect, useState, type FormEvent } from 'react'
import { useApp } from '../../store'
import type { Todo } from '../../types'
import { Field, Checkbox } from '../../components/Field'
import { useNow } from '../../hooks/useNow'
import { assistantApi } from '../../api/assistant'

const PRIO_STYLE: Record<Todo['priority'], string> = {
  high: 'bg-crisis-50 text-crisis-700',
  normal: 'bg-maxi-100 text-maxi-800',
  low: 'bg-ink/5 text-ink/60',
}

export default function Todos() {
  const { todos, set } = useApp()
  const now = useNow()
  const [showForm, setShowForm] = useState(false)
  const [editing, setEditing] = useState<Todo | null>(null)
  const [form, setForm] = useState({
    title: '',
    notes: '',
    due: '',
    priority: 'normal' as Todo['priority'],
    nudges: true,
  })
  const [celebrate, setCelebrate] = useState(false)

  useEffect(() => {
    assistantApi
      .todos()
      .then((rows) =>
        set(
          'todos',
          rows.map((row) => ({
            id: row.id,
            title: row.title,
            notes: row.notes ?? undefined,
            dueAt: row.due_at ?? undefined,
            priority: row.priority,
            nudges: row.nudges_on,
            completedAt: row.completed_at ?? undefined,
          })),
        ),
      )
      .catch(() => undefined)
  }, [set])

  const open = todos
    .filter((t) => !t.completedAt)
    .sort((a, b) => (a.dueAt ?? '9').localeCompare(b.dueAt ?? '9'))
  const done = todos.filter((t) => t.completedAt)

  const openEdit = (t: Todo) => {
    setEditing(t)
    setForm({
      title: t.title,
      notes: t.notes ?? '',
      priority: t.priority,
      nudges: t.nudges,
      due: t.dueAt ? new Date(t.dueAt).toISOString().slice(0, 16) : '',
    })
    setShowForm(true)
  }

  const save = async (e: FormEvent) => {
    e.preventDefault()
    if (!form.title.trim()) return
    const data = {
      title: form.title.trim(),
      notes: form.notes.trim() || undefined,
      dueAt: form.due ? new Date(form.due).toISOString() : undefined,
      priority: form.priority,
      nudges: form.nudges,
    }
    if (editing) {
      const row = await assistantApi.updateTodo(editing.id, {
        title: data.title,
        notes: data.notes,
        due_at: data.dueAt,
        priority: data.priority,
        nudges_on: data.nudges,
      })
      set(
        'todos',
        todos.map((t) =>
          t.id === editing.id
            ? {
                ...t,
                title: row.title,
                notes: row.notes ?? undefined,
                dueAt: row.due_at ?? undefined,
                priority: row.priority,
                nudges: row.nudges_on,
              }
            : t,
        ),
      )
    } else {
      const row = await assistantApi.createTodo({
        title: data.title,
        notes: data.notes,
        due_at: data.dueAt,
        priority: data.priority,
        nudges_on: data.nudges,
      })
      set('todos', [
        ...todos,
        {
          id: row.id,
          title: row.title,
          notes: row.notes ?? undefined,
          dueAt: row.due_at ?? undefined,
          priority: row.priority,
          nudges: row.nudges_on,
          completedAt: row.completed_at ?? undefined,
        },
      ])
    }
    setShowForm(false)
    setEditing(null)
    setForm({ title: '', notes: '', due: '', priority: 'normal', nudges: true })
  }

  const complete = async (t: Todo) => {
    await assistantApi.completeTodo(t.id)
    set(
      'todos',
      todos.map((x) => (x.id === t.id ? { ...x, completedAt: new Date().toISOString() } : x)),
    )
    setCelebrate(true)
    setTimeout(() => setCelebrate(false), 2500)
  }
  const reopen = async (t: Todo) => {
    await assistantApi.reopenTodo(t.id)
    set(
      'todos',
      todos.map((x) => (x.id === t.id ? { ...x, completedAt: undefined } : x)),
    )
  }
  const remove = async (id: string) => {
    await assistantApi.deleteTodo(id)
    set(
      'todos',
      todos.filter((t) => t.id !== id),
    )
  }

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-maxi-900">To-dos ✅</h1>
          <p className="text-sm text-ink/60">
            Gentle nudges 24 h and 2 h before a deadline — never pressure.
          </p>
        </div>
        <button
          className="btn-primary"
          onClick={() => {
            setEditing(null)
            setShowForm((s) => !s)
          }}
        >
          {showForm ? 'Close' : 'Add to-do'}
        </button>
      </header>

      {celebrate && (
        <p aria-live="polite" className="card !bg-calm-50 text-center font-extrabold text-calm-700">
          🎉 Maxi is celebrating with you — nice work!
        </p>
      )}

      {showForm && (
        <form onSubmit={(event) => void save(event)} className="card space-y-3">
          <Field
            label="Title"
            maxLength={200}
            value={form.title}
            onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
          />
          <div>
            <label htmlFor="t-notes" className="label">
              Notes (optional)
            </label>
            <textarea
              id="t-notes"
              className="field min-h-20"
              maxLength={1000}
              value={form.notes}
              onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))}
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Field
              label="Due (optional)"
              type="datetime-local"
              value={form.due}
              onChange={(e) => setForm((f) => ({ ...f, due: e.target.value }))}
            />
            <div>
              <label htmlFor="t-prio" className="label">
                Priority
              </label>
              <select
                id="t-prio"
                className="field"
                value={form.priority}
                onChange={(e) =>
                  setForm((f) => ({ ...f, priority: e.target.value as Todo['priority'] }))
                }
              >
                <option value="low">Low</option>
                <option value="normal">Normal</option>
                <option value="high">High</option>
              </select>
            </div>
          </div>
          <Checkbox
            label="Send me deadline nudges for this to-do"
            checked={form.nudges}
            onChange={(e) => setForm((f) => ({ ...f, nudges: e.target.checked }))}
          />
          <button type="submit" className="btn-primary w-full">
            {editing ? 'Save changes' : 'Add'}
          </button>
        </form>
      )}

      <section aria-label="Open to-dos">
        {open.length === 0 ? (
          <div className="card py-10 text-center text-ink/60">Nothing open. Breathe easy 🌿</div>
        ) : (
          <ul className="space-y-2">
            {open.map((t) => {
              const overdue = t.dueAt && new Date(t.dueAt).getTime() < now
              return (
                <li key={t.id} className="card flex flex-wrap items-start gap-3 !p-4">
                  <button
                    onClick={() => void complete(t)}
                    aria-label={`Mark "${t.title}" complete`}
                    className="mt-0.5 size-6 shrink-0 rounded-full border-2 border-maxi-300 transition hover:border-calm-500 hover:bg-calm-100 focus-visible:outline-3 focus-visible:outline-maxi-500"
                  />
                  <div className="min-w-0 flex-1">
                    <p className="font-bold">{t.title}</p>
                    {t.notes && <p className="text-sm text-ink/60">{t.notes}</p>}
                    <p className="mt-1 flex flex-wrap items-center gap-2 text-xs">
                      <span className={`chip ${PRIO_STYLE[t.priority]}`}>{t.priority}</span>
                      {t.dueAt && (
                        <span className={overdue ? 'font-bold text-crisis-700' : 'text-ink/50'}>
                          {overdue ? 'Overdue · ' : 'Due '}
                          {new Date(t.dueAt).toLocaleString([], {
                            weekday: 'short',
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </span>
                      )}
                      {t.nudges && t.dueAt && <span className="text-ink/40">· nudges on</span>}
                    </p>
                  </div>
                  <div className="flex gap-1">
                    <button
                      className="btn-ghost !min-h-0 !px-3 !py-1 text-xs"
                      onClick={() => openEdit(t)}
                    >
                      Edit
                    </button>
                    <button
                      className="btn-ghost !min-h-0 !px-3 !py-1 text-xs text-crisis-700"
                      onClick={() => void remove(t.id)}
                    >
                      Delete
                    </button>
                  </div>
                </li>
              )
            })}
          </ul>
        )}
      </section>

      {done.length > 0 && (
        <section aria-label="Completed to-dos">
          <h2 className="mb-2 text-sm font-extrabold uppercase tracking-wide text-ink/40">
            Completed (kept 30 days)
          </h2>
          <ul className="space-y-2">
            {done.map((t) => (
              <li key={t.id} className="card flex items-center gap-3 !p-4 opacity-70">
                <span
                  className="flex size-6 items-center justify-center rounded-full bg-calm-500 text-xs text-white"
                  aria-hidden="true"
                >
                  ✓
                </span>
                <p className="flex-1 font-bold line-through">{t.title}</p>
                <button
                  className="btn-ghost !min-h-0 !px-3 !py-1 text-xs"
                  onClick={() => void reopen(t)}
                >
                  Reopen
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  )
}
