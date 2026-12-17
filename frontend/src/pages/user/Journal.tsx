import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { journalApi, toJournal } from '../../api/features'
import type { JournalEntry } from '../../types'

export function JournalList() {
  const [entries, setEntries] = useState<JournalEntry[]>([])
  const [q, setQ] = useState('')
  const [confirmId, setConfirmId] = useState<string | null>(null)

  useEffect(() => {
    journalApi
      .list(q.trim() || undefined)
      .then((rows) => setEntries(rows.map(toJournal)))
      .catch(() => undefined)
  }, [q])

  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-maxi-900">Your journal 📓</h1>
          <p className="text-sm text-ink/60">Private and encrypted. Only you can ever read this.</p>
        </div>
        <Link to="/journal/new" className="btn-primary">
          New entry
        </Link>
      </header>

      <div>
        <label htmlFor="journal-search" className="sr-only">
          Search entries
        </label>
        <input
          id="journal-search"
          type="search"
          maxLength={100}
          className="field"
          placeholder="Search your entries…"
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
      </div>

      {entries.length === 0 ? (
        <div className="card py-10 text-center">
          <p className="text-4xl" aria-hidden="true">
            🍃
          </p>
          <p className="mt-2 font-bold text-maxi-800">
            {q ? 'No entries match your search.' : 'No entries yet.'}
          </p>
          {!q && (
            <p className="mt-1 text-sm text-ink/60">
              Even two sentences count. Start with how today felt.
            </p>
          )}
        </div>
      ) : (
        <ul className="space-y-3">
          {entries.map((e) => (
            <li
              key={e.id}
              className="card flex items-start gap-3 !p-4 transition hover:shadow-lift"
            >
              <Link
                to={`/journal/${e.id}`}
                className="min-w-0 flex-1 rounded-xl focus-visible:outline-3 focus-visible:outline-maxi-500"
              >
                <p className="truncate font-extrabold text-maxi-800">
                  {e.title || 'Untitled entry'}
                </p>
                <p className="mt-0.5 line-clamp-2 text-sm text-ink/60">{e.body}</p>
                <p className="mt-1 text-xs text-ink/40">
                  {new Date(e.at).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}
                </p>
              </Link>
              <button
                className="btn-ghost !min-h-0 !px-3 !py-1 text-xs text-crisis-700"
                onClick={() => setConfirmId(e.id)}
              >
                Delete
              </button>
            </li>
          ))}
        </ul>
      )}

      {confirmId && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-ink/40 p-6"
          role="dialog"
          aria-modal="true"
          aria-label="Delete entry"
        >
          <div className="w-full max-w-sm rounded-3xl bg-white p-6 shadow-lift">
            <h2 className="font-extrabold text-maxi-900">Delete this entry?</h2>
            <p className="mt-1 text-sm text-ink/60">
              There is no recycle bin — this cannot be undone.
            </p>
            <div className="mt-4 flex gap-2">
              <button className="btn-ghost flex-1" onClick={() => setConfirmId(null)}>
                Cancel
              </button>
              <button
                className="btn-danger flex-1"
                onClick={async () => {
                  try {
                    await journalApi.delete(confirmId)
                    setEntries((rows) => rows.filter((e) => e.id !== confirmId))
                    setConfirmId(null)
                  } catch {
                    setConfirmId(null)
                  }
                }}
              >
                Delete
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

export function JournalEditor() {
  const { id } = useParams()
  const nav = useNavigate()
  const [existing, setExisting] = useState<JournalEntry | null>(null)
  const [loaded, setLoaded] = useState(!id)
  const [title, setTitle] = useState('')
  const [body, setBody] = useState('')
  const [error, setError] = useState('')
  const [toast, setToast] = useState(false)

  useEffect(() => {
    if (!id) return
    journalApi
      .get(id)
      .then((row) => {
        const entry = toJournal(row)
        setExisting(entry)
        setTitle(entry.title)
        setBody(entry.body)
        setLoaded(true)
      })
      .catch(() => {
        setExisting(null)
        setLoaded(true)
      })
  }, [id])

  if (id && loaded && existing === null) {
    return (
      <div className="py-12 text-center">
        <h1 className="text-2xl font-extrabold text-maxi-900">Entry not found</h1>
        <Link to="/journal" className="btn-secondary mt-4">
          Back to journal
        </Link>
      </div>
    )
  }

  const save = async () => {
    const b = body.trim()
    if (b.length < 1 || b.length > 10_000) {
      setError('Your entry needs between 1 and 10,000 characters.')
      return
    }
    try {
      if (id) await journalApi.update(id, title.trim(), b)
      else await journalApi.create(title.trim(), b)
      setToast(true)
      setTimeout(() => nav('/journal'), 700)
    } catch {
      setError('Could not save your entry. Your text is still here.')
    }
  }

  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <header className="flex items-center justify-between">
        <h1 className="text-2xl font-extrabold text-maxi-900">
          {existing ? 'Edit entry' : 'New entry'}
        </h1>
        <Link to="/journal" className="btn-ghost">
          Back
        </Link>
      </header>

      <div className="card space-y-4">
        <div>
          <label htmlFor="j-title" className="label">
            Title (optional)
          </label>
          <input
            id="j-title"
            className="field"
            maxLength={120}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Give it a name, or don’t"
          />
        </div>
        <div>
          <label htmlFor="j-body" className="label">
            What’s on your mind?
          </label>
          <textarea
            id="j-body"
            className={`field min-h-72 resize-y leading-relaxed ${error ? '!border-crisis-500' : ''}`}
            maxLength={10_000}
            value={body}
            onChange={(e) => {
              setBody(e.target.value)
              setError('')
            }}
            placeholder="This space is only yours. Maxi’s AI never reads it."
            aria-describedby={error ? 'j-err' : undefined}
          />
          <div className="mt-1 flex justify-between text-xs">
            {error ? (
              <p id="j-err" className="font-bold text-crisis-700">
                {error}
              </p>
            ) : (
              <span className="text-ink/40">Draft autosaves in memory while you write.</span>
            )}
            <span className="text-ink/40">{body.length.toLocaleString()}/10,000</span>
          </div>
        </div>
      </div>

      <div className="flex justify-end gap-2">
        <button className="btn-primary" onClick={() => void save()}>
          Save
        </button>
      </div>

      {toast && (
        <p
          aria-live="polite"
          className="fixed bottom-6 left-1/2 -translate-x-1/2 rounded-full bg-calm-600 px-5 py-2 text-sm font-bold text-white shadow-lift"
        >
          Saved ✓
        </p>
      )}
    </div>
  )
}
