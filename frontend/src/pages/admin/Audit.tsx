import { useEffect, useState } from 'react'
import { adminApi, type AuditLogOut } from '../../api/features'

const EVENT_CODES = [
  'all',
  'login_success',
  'consent_changed',
  'counsellor_view',
  'account_suspended',
  'retention_run',
  'tool_rejected',
]

export default function Audit() {
  const [codeF, setCodeF] = useState('all')
  const [actorF, setActorF] = useState('all')
  const [range, setRange] = useState<7 | 30 | 90>(30)
  const [rows, setRows] = useState<AuditLogOut[]>([])

  useEffect(() => {
    const actorRole =
      actorF === 'all'
        ? undefined
        : actorF === 'u-'
          ? 'user'
          : actorF === 'c-'
            ? 'counsellor'
            : actorF === 'a-'
              ? 'admin'
              : 'system'
    adminApi
      .audit(codeF === 'all' ? undefined : codeF, actorRole, range)
      .then(setRows)
      .catch(() => setRows([]))
  }, [codeF, actorF, range])

  return (
    <div className="space-y-5">
      <header>
        <h1 className="text-2xl font-extrabold text-maxi-900">Audit log</h1>
        <p className="text-sm text-ink/60">
          Security-relevant events only — never user content. User targets are hashed. Purged after
          12 months.
        </p>
      </header>

      <div className="card flex flex-wrap items-end gap-3 !p-4">
        <div>
          <label htmlFor="audit-code" className="label">
            Event code
          </label>
          <select
            id="audit-code"
            className="field !w-auto"
            value={codeF}
            onChange={(e) => setCodeF(e.target.value)}
          >
            {EVENT_CODES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="audit-actor" className="label">
            Actor role
          </label>
          <select
            id="audit-actor"
            className="field !w-auto"
            value={actorF}
            onChange={(e) => setActorF(e.target.value)}
          >
            <option value="all">all</option>
            <option value="u-">user</option>
            <option value="c-">counsellor</option>
            <option value="a-">admin</option>
            <option value="system">system</option>
          </select>
        </div>
        <div>
          <label htmlFor="audit-range" className="label">
            Date range (max 90 days)
          </label>
          <select
            id="audit-range"
            className="field !w-auto"
            value={range}
            onChange={(e) => setRange(+e.target.value as 7 | 30 | 90)}
          >
            <option value={7}>Last 7 days</option>
            <option value={30}>Last 30 days</option>
            <option value={90}>Last 90 days</option>
          </select>
        </div>
        <button
          className="btn-secondary ml-auto"
          onClick={() => alert('CSV export started (demo)')}
        >
          Export CSV
        </button>
      </div>

      <div className="card overflow-x-auto !p-0">
        <table className="w-full min-w-[560px] text-left text-sm">
          <caption className="sr-only">Audit events</caption>
          <thead>
            <tr className="border-b border-maxi-100 text-xs uppercase tracking-wide text-ink/40">
              <th scope="col" className="px-5 py-3">
                Time
              </th>
              <th scope="col" className="px-5 py-3">
                Event code
              </th>
              <th scope="col" className="px-5 py-3">
                Actor
              </th>
              <th scope="col" className="px-5 py-3">
                Target
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id} className="border-b border-maxi-50 last:border-0">
                <td className="px-5 py-3 whitespace-nowrap text-ink/60">
                  {new Date(r.occurred_at).toLocaleString([], {
                    dateStyle: 'medium',
                    timeStyle: 'short',
                  })}
                </td>
                <td className="px-5 py-3">
                  <span className="chip bg-maxi-100 font-mono text-maxi-800">{r.event}</span>
                </td>
                <td className="px-5 py-3 font-mono">{r.actor_id ?? r.actor_role}</td>
                <td className="px-5 py-3 font-mono text-ink/50">{r.target_hash ?? '—'}</td>
              </tr>
            ))}
            {rows.length === 0 && (
              <tr>
                <td colSpan={4} className="px-5 py-8 text-center text-ink/50">
                  No events match the filters.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  )
}
