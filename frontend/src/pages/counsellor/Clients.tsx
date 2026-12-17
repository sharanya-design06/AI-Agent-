import { useEffect, useMemo, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { LineChart } from '../../components/Charts'
import { counsellorApi, type CounsellorClientOut, type MoodSummaryOut } from '../../api/features'

export function ClientList() {
  const [clients, setClients] = useState<CounsellorClientOut[]>([])

  useEffect(() => {
    counsellorApi
      .clients()
      .then(setClients)
      .catch(() => setClients([]))
  }, [])

  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <header>
        <h1 className="text-2xl font-extrabold text-maxi-900">Your clients</h1>
        <p className="text-sm text-ink/60">
          People who chose to share their mood summary with you. You never see names, emails, notes,
          chat or journals.
        </p>
      </header>

      {clients.length === 0 ? (
        <div className="card py-12 text-center text-ink/60">No one has shared with you yet.</div>
      ) : (
        <ul className="space-y-3">
          {clients.map((c) => (
            <li key={c.grant_id}>
              <Link
                to={`/counsellor/clients/${c.grant_id}`}
                className="card flex items-center gap-4 !p-4 transition hover:shadow-lift"
              >
                <span
                  className="flex size-11 items-center justify-center rounded-full bg-maxi-100 font-extrabold text-maxi-700"
                  aria-hidden="true"
                >
                  {c.label.slice(-4, -2)}
                </span>
                <span className="flex-1">
                  <span className="block font-extrabold text-maxi-800">{c.label}</span>
                  <span className="block text-xs text-ink/50">
                    Window: {c.window} · granted {new Date(c.granted_at).toLocaleDateString()}
                  </span>
                </span>
                <span aria-hidden="true" className="text-maxi-400">
                  →
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

export function ClientSummary() {
  const { grantId } = useParams()
  const [range, setRange] = useState<7 | 30>(30)
  const [summary, setSummary] = useState<MoodSummaryOut | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    if (!grantId) return
    counsellorApi
      .summary(grantId)
      .then((row) => {
        setSummary(row)
        setLoading(false)
      })
      .catch(() => {
        setSummary(null)
        setLoading(false)
      })
  }, [grantId])

  const points = useMemo(() => {
    if (!summary) return []
    return summary.points.slice(-range).map((point) => ({
      x: new Date(`${point.date}T12:00:00Z`).toLocaleDateString([], {
        day: 'numeric',
        month: 'short',
      }),
      y: point.average,
    }))
  }, [range, summary])
  const weekly = summary?.weekly_average?.toFixed(1) ?? '—'

  if (!loading && !summary) {
    return (
      <div className="py-12 text-center">
        <h1 className="text-2xl font-extrabold text-maxi-900">Access ended</h1>
        <p className="mt-2 text-ink/60">This sharing grant is no longer active.</p>
        <Link to="/counsellor" className="btn-secondary mt-4">
          Back to clients
        </Link>
      </div>
    )
  }

  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-maxi-900">
            Client {grantId?.replaceAll('-', '').slice(0, 4).toUpperCase()}
          </h1>
          <p className="text-sm text-ink/60">Mood summary · window {summary?.window}</p>
        </div>
        <Link to="/counsellor" className="btn-ghost">
          Back
        </Link>
      </header>

      <p className="rounded-2xl bg-maxi-100 px-4 py-2 text-center text-xs font-bold text-maxi-800">
        Shared by the user · read-only · revocable by them at any time
      </p>

      <section className="card">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="font-extrabold text-maxi-800">Daily mood average</h2>
          <div role="group" aria-label="Chart range" className="flex rounded-full bg-maxi-100 p-1">
            {([7, 30] as const).map((r) => (
              <button
                key={r}
                aria-pressed={range === r}
                onClick={() => setRange(r)}
                className={`rounded-full px-4 py-1 text-sm font-bold ${range === r ? 'bg-white text-maxi-800 shadow-soft' : 'text-ink/60'}`}
              >
                {r}d
              </button>
            ))}
          </div>
        </div>
        <LineChart points={points} label={`Daily mood average over ${range} days`} />
      </section>

      <section className="grid gap-4 sm:grid-cols-2">
        <div className="card text-center">
          <p className="text-sm font-bold text-ink/50">Weekly average</p>
          <p className="text-4xl font-extrabold text-maxi-700">
            {weekly}
            <span className="text-lg text-ink/40">/5</span>
          </p>
        </div>
        <div className="card text-center">
          <p className="text-sm font-bold text-ink/50">Check-ins in window</p>
          <p className="text-4xl font-extrabold text-maxi-700">
            {summary?.check_in_count ?? 0}
          </p>
        </div>
      </section>

      <p className="text-center text-xs text-ink/40">
        No notes, tags, chat or journal content is ever shared.
      </p>
    </div>
  )
}
