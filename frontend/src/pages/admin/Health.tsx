import { useState } from 'react'

interface Check {
  name: string
  status: 'ok' | 'warn' | 'fail'
  detail: string
}

const CHECKS: Check[] = [
  { name: 'Database', status: 'ok', detail: 'PostgreSQL · 12 ms avg query' },
  { name: 'Scheduler heartbeat', status: 'ok', detail: 'Last beat 14 s ago (alert at 2 min)' },
  { name: 'Push queue depth', status: 'ok', detail: '3 pending' },
  { name: 'Lyzr reachability', status: 'warn', detail: 'p95 latency 7.8 s (budget 8 s)' },
  { name: 'Email provider', status: 'ok', detail: 'All sends delivered in last hour' },
  { name: 'Error rate (5xx)', status: 'ok', detail: '0.02% over 24 h' },
]

const STYLE: Record<Check['status'], { chip: string; dot: string; label: string }> = {
  ok: { chip: 'bg-calm-100 text-calm-700', dot: 'bg-calm-500', label: 'Healthy' },
  warn: { chip: 'bg-amber-100 text-amber-700', dot: 'bg-amber-500', label: 'Watch' },
  fail: { chip: 'bg-crisis-50 text-crisis-700', dot: 'bg-crisis-500', label: 'Failing' },
}

export default function Health() {
  const [refreshedAt, setRefreshedAt] = useState(new Date())

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-maxi-900">System health</h1>
          <p className="text-sm text-ink/60">Last refreshed {refreshedAt.toLocaleTimeString()}</p>
        </div>
        <button className="btn-secondary" onClick={() => setRefreshedAt(new Date())}>
          Refresh
        </button>
      </header>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {CHECKS.map((c) => {
          const s = STYLE[c.status]
          return (
            <div
              key={c.name}
              className={`card ${c.status === 'fail' ? '!border-2 !border-crisis-500' : ''}`}
            >
              <div className="flex items-center justify-between">
                <h2 className="font-extrabold text-maxi-800">{c.name}</h2>
                <span className={`chip ${s.chip}`}>
                  <span className={`mr-1.5 size-2 rounded-full ${s.dot}`} aria-hidden="true" />
                  {s.label}
                </span>
              </div>
              <p className="mt-2 text-sm text-ink/60">{c.detail}</p>
            </div>
          )
        })}
      </div>
    </div>
  )
}
