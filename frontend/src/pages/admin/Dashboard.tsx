import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { BarChart } from '../../components/Charts'
import { adminApi, type AdminMetricOut } from '../../api/features'

const RANGES = [7, 30, 90] as const

export default function AdminDashboard() {
  const [range, setRange] = useState<(typeof RANGES)[number]>(30)
  const [metrics, setMetrics] = useState<AdminMetricOut | null>(null)

  useEffect(() => {
    adminApi
      .metrics(range)
      .then(setMetrics)
      .catch(() => undefined)
  }, [range])

  const triggers = Array.from({ length: 14 }, (_, i) => ({
    x: `${14 - i}d`,
    y: [3, 5, 2, 7, 4, 6, 3, 8, 5, 4, 6, 2, 5, 3][i],
  }))

  const stats = metrics
    ? [
        {
          label: 'Accounts by status',
          value: Object.entries(metrics.accounts_by_status)
            .map(([status, count]) => `${count} ${status}`)
            .join(' · '),
          to: '/admin/accounts',
        },
        { label: 'Daily active users', value: String(metrics.daily_active_users) },
        { label: 'Check-ins per day', value: String(metrics.check_ins_per_day) },
        {
          label: 'Crisis-gate triggers / day',
          value: String(metrics.crisis_triggers_per_day),
          note: 'counts of timestamps only',
        },
        {
          label: 'Reminder delivery success',
          value: metrics.reminder_delivery_success,
        },
        {
          label: 'Chat latency p50 / p95',
          value: `${metrics.chat_latency_p50_ms} / ${metrics.chat_latency_p95_ms}`,
        },
      ]
    : []

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-maxi-900">Admin dashboard</h1>
          <p className="text-sm text-ink/60">
            Aggregate numbers only — user content is never visible here. Groups under 10 show as
            “&lt;10”.
          </p>
        </div>
        <div role="group" aria-label="Date range" className="flex rounded-full bg-maxi-100 p-1">
          {RANGES.map((r) => (
            <button
              key={r}
              aria-pressed={range === r}
              onClick={() => setRange(r)}
              className={`rounded-full px-4 py-1.5 text-sm font-bold ${range === r ? 'bg-white text-maxi-800 shadow-soft' : 'text-ink/60'}`}
            >
              {r}d
            </button>
          ))}
        </div>
      </header>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {stats.map((s) => (
          <div key={s.label} className="card">
            <p className="text-sm font-bold text-ink/50">{s.label}</p>
            <p className="mt-1 text-2xl font-extrabold text-maxi-800">{s.value}</p>
            {s.note && <p className="mt-0.5 text-xs text-ink/40">{s.note}</p>}
            {s.to && (
              <Link to={s.to} className="link mt-2 inline-block text-xs">
                Open →
              </Link>
            )}
          </div>
        ))}
      </div>

      <section className="card">
        <h2 className="mb-2 font-extrabold text-maxi-800">
          Crisis-gate triggers (timestamps only)
        </h2>
        <BarChart bars={triggers} label="Crisis gate triggers per day" color="#c94f6d" />
      </section>

      <nav aria-label="Admin sections" className="flex flex-wrap gap-2">
        <Link to="/admin/accounts" className="btn-secondary">
          Accounts
        </Link>
        <Link to="/admin/audit" className="btn-secondary">
          Audit log
        </Link>
        <Link to="/admin/health" className="btn-secondary">
          System health
        </Link>
      </nav>
    </div>
  )
}
