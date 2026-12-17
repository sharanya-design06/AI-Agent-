import { useEffect, useMemo, useState } from 'react'
import Modal from '../../components/Modal'
import { adminApi, type AccountOut } from '../../api/features'

const REASONS = ['abuse', 'security', 'owner_request', 'other'] as const

const STATUS_STYLE: Record<string, string> = {
  active: 'bg-calm-100 text-calm-700',
  suspended: 'bg-crisis-50 text-crisis-700',
  deactivated: 'bg-ink/10 text-ink/60',
  invited: 'bg-maxi-100 text-maxi-800',
}

export default function Accounts() {
  const [rows, setRows] = useState<AccountOut[]>([])
  const [q, setQ] = useState('')
  const [roleF, setRoleF] = useState('all')
  const [statusF, setStatusF] = useState('all')
  const [suspending, setSuspending] = useState<string | null>(null)
  const [reason, setReason] = useState<(typeof REASONS)[number]>('abuse')
  const [notice, setNotice] = useState('')

  useEffect(() => {
    adminApi
      .accounts()
      .then(setRows)
      .catch(() => setRows([]))
  }, [])

  const filtered = useMemo(
    () =>
      rows.filter(
        (r) =>
          (!q || r.email.includes(q.toLowerCase()) || r.id.includes(q.toLowerCase())) &&
          (roleF === 'all' || r.role === roleF) &&
          (statusF === 'all' || r.status === statusF),
      ),
    [rows, q, roleF, statusF],
  )

  const setStatus = async (id: string, status: string) => {
    const target = rows.find((r) => r.id === id)
    if (status === 'suspended' && target?.role === 'admin') {
      setNotice('An admin cannot suspend themselves or the last active admin.')
      return
    }
    try {
      await adminApi.setStatus(
        id,
        status as 'suspended' | 'active',
        status === 'suspended' ? reason : undefined,
      )
      setRows((rs) => rs.map((r) => (r.id === id ? { ...r, status } : r)))
      setNotice(`Status changed. Audit event written. A generic email (no reason text) was sent.`)
    } catch {
      setNotice('Could not change status.')
    }
  }

  return (
    <div className="space-y-5">
      <header>
        <h1 className="text-2xl font-extrabold text-maxi-900">Accounts</h1>
        <p className="text-sm text-ink/60">
          Manage account status only — user content is never accessible.
        </p>
      </header>

      <div className="card flex flex-wrap gap-3 !p-4">
        <div className="min-w-48 flex-1">
          <label htmlFor="acc-q" className="sr-only">
            Search by masked email or account id
          </label>
          <input
            id="acc-q"
            type="search"
            className="field"
            placeholder="Search masked email or id…"
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
        </div>
        <div>
          <label htmlFor="acc-role" className="sr-only">
            Filter by role
          </label>
          <select
            id="acc-role"
            className="field !w-auto"
            value={roleF}
            onChange={(e) => setRoleF(e.target.value)}
          >
            <option value="all">All roles</option>
            <option value="user">User</option>
            <option value="counsellor">Counsellor</option>
            <option value="admin">Admin</option>
          </select>
        </div>
        <div>
          <label htmlFor="acc-status" className="sr-only">
            Filter by status
          </label>
          <select
            id="acc-status"
            className="field !w-auto"
            value={statusF}
            onChange={(e) => setStatusF(e.target.value)}
          >
            <option value="all">All statuses</option>
            <option value="active">Active</option>
            <option value="suspended">Suspended</option>
            <option value="deactivated">Deactivated</option>
          </select>
        </div>
      </div>

      {notice && (
        <p
          aria-live="polite"
          className="rounded-2xl bg-maxi-100 px-4 py-2 text-sm font-bold text-maxi-800"
        >
          {notice}
        </p>
      )}

      <div className="card overflow-x-auto !p-0">
        <table className="w-full min-w-[560px] text-left text-sm">
          <caption className="sr-only">Accounts</caption>
          <thead>
            <tr className="border-b border-maxi-100 text-xs uppercase tracking-wide text-ink/40">
              <th scope="col" className="px-5 py-3">
                Account id
              </th>
              <th scope="col" className="px-5 py-3">
                Email (masked)
              </th>
              <th scope="col" className="px-5 py-3">
                Role
              </th>
              <th scope="col" className="px-5 py-3">
                Status
              </th>
              <th scope="col" className="px-5 py-3">
                Actions
              </th>
            </tr>
          </thead>
          <tbody>
            {filtered.map((r) => (
              <tr key={r.id} className="border-b border-maxi-50 last:border-0">
                <td className="px-5 py-3 font-mono">{r.id}</td>
                <td className="px-5 py-3">{r.email}</td>
                <td className="px-5 py-3">{r.role}</td>
                <td className="px-5 py-3">
                  <span className={`chip ${STATUS_STYLE[r.status]}`}>{r.status}</span>
                </td>
                <td className="px-5 py-3">
                  {r.status === 'active' ? (
                    <button
                      className="btn-ghost !min-h-0 !px-3 !py-1 text-xs text-crisis-700"
                      onClick={() => setSuspending(r.id)}
                    >
                      Suspend…
                    </button>
                  ) : r.status === 'suspended' ? (
                    <button
                      className="btn-ghost !min-h-0 !px-3 !py-1 text-xs"
                      onClick={() => void setStatus(r.id, 'active')}
                    >
                      Reactivate
                    </button>
                  ) : (
                    <span className="text-xs text-ink/40">—</span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {suspending && (
        <Modal title="Suspend account" onClose={() => setSuspending(null)}>
          <p className="text-sm text-ink/70">
            Suspending <strong className="font-mono">{suspending}</strong> revokes all of their
            sessions immediately. They receive a generic email with no reason text.
          </p>
          <label htmlFor="sus-reason" className="label mt-4">
            Reason code (required)
          </label>
          <select
            id="sus-reason"
            className="field"
            value={reason}
            onChange={(e) => setReason(e.target.value as typeof reason)}
          >
            {REASONS.map((r) => (
              <option key={r} value={r}>
                {r}
              </option>
            ))}
          </select>
          <div className="mt-4 flex gap-2">
            <button className="btn-ghost flex-1" onClick={() => setSuspending(null)}>
              Cancel
            </button>
            <button
              className="btn-danger flex-1"
              onClick={() => {
                void setStatus(suspending, 'suspended')
                setSuspending(null)
              }}
            >
              Suspend
            </button>
          </div>
        </Modal>
      )}
    </div>
  )
}
