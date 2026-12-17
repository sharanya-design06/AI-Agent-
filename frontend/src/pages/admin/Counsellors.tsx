import { useEffect, useState, type FormEvent } from 'react'
import { Field } from '../../components/Field'
import { adminApi, type CounsellorOut } from '../../api/features'

export default function Counsellors() {
  const [rows, setRows] = useState<CounsellorOut[]>([])
  const [email, setEmail] = useState('')
  const [name, setName] = useState('')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  useEffect(() => {
    adminApi
      .counsellors()
      .then(setRows)
      .catch(() => setRows([]))
  }, [])

  const invite = async (e: FormEvent) => {
    e.preventDefault()
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
      setError('Enter a valid email address.')
      return
    }
    if (rows.some((r) => r.email === email.toLowerCase())) {
      setError('An invitation for this email already exists.')
      return
    }
    try {
      const row = await adminApi.inviteCounsellor(email.toLowerCase(), name)
      setRows((rs) => [
        ...rs,
        {
          id: row.id,
          email: email.toLowerCase(),
          display_name: name || email.split('@')[0],
          status: row.status,
        },
      ])
      setEmail('')
      setName('')
      setError('')
      setNotice('Invitation email sent. The link expires in 72 hours.')
    } catch {
      setError('Could not invite this counsellor.')
    }
  }

  const act = async (id: string, status: string, msg: string) => {
    try {
      await adminApi.setStatus(
        id,
        status as 'suspended' | 'active',
        status === 'suspended' ? 'other' : undefined,
      )
      setRows((rs) => rs.map((r) => (r.id === id ? { ...r, status } : r)))
      setNotice(msg)
    } catch {
      setNotice('Could not change account status.')
    }
  }

  return (
    <div className="space-y-5">
      <header>
        <h1 className="text-2xl font-extrabold text-maxi-900">Counsellors</h1>
        <p className="text-sm text-ink/60">
          Invited counsellors set their own password and enrol two-factor on first login.
        </p>
      </header>

      <form
        onSubmit={(event) => void invite(event)}
        className="card flex flex-wrap items-end gap-3 !p-4"
        aria-label="Invite a counsellor"
      >
        <div className="min-w-56 flex-1">
          <Field
            label="Email"
            type="email"
            value={email}
            onChange={(e) => {
              setEmail(e.target.value)
              setError('')
            }}
            error={error}
            placeholder="counsellor@clinic.org"
          />
        </div>
        <div className="min-w-44 flex-1">
          <Field
            label="Display name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Optional"
          />
        </div>
        <button type="submit" className="btn-primary">
          Invite
        </button>
      </form>

      {notice && (
        <p
          aria-live="polite"
          className="rounded-2xl bg-calm-50 px-4 py-2 text-sm font-bold text-calm-700"
        >
          {notice}
        </p>
      )}

      <div className="card overflow-x-auto !p-0">
        <table className="w-full min-w-[520px] text-left text-sm">
          <caption className="sr-only">Counsellors</caption>
          <thead>
            <tr className="border-b border-maxi-100 text-xs uppercase tracking-wide text-ink/40">
              <th scope="col" className="px-5 py-3">
                Name
              </th>
              <th scope="col" className="px-5 py-3">
                Email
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
            {rows.map((r) => (
              <tr key={r.id} className="border-b border-maxi-50 last:border-0">
                <td className="px-5 py-3 font-bold">{r.display_name ?? '—'}</td>
                <td className="px-5 py-3">{r.email}</td>
                <td className="px-5 py-3">
                  <span
                    className={`chip ${r.status === 'active' ? 'bg-calm-100 text-calm-700' : r.status === 'invited' ? 'bg-maxi-100 text-maxi-800' : 'bg-crisis-50 text-crisis-700'}`}
                  >
                    {r.status}
                  </span>
                </td>
                <td className="px-5 py-3">
                  <div className="flex gap-1">
                    {r.status === 'invited' && (
                      <button
                        className="btn-ghost !min-h-0 !px-3 !py-1 text-xs"
                        onClick={async () => {
                          await adminApi.resendInvitation(r.id)
                          setNotice('Invitation re-sent.')
                        }}
                      >
                        Resend
                      </button>
                    )}
                    {r.status === 'active' && (
                      <button
                        className="btn-ghost !min-h-0 !px-3 !py-1 text-xs text-crisis-700"
                        onClick={() =>
                          void act(
                            r.id,
                            'suspended',
                            'Counsellor suspended. Their sessions were revoked.',
                          )
                        }
                      >
                        Suspend
                      </button>
                    )}
                    {r.status === 'suspended' && (
                      <button
                        className="btn-ghost !min-h-0 !px-3 !py-1 text-xs"
                        onClick={() =>
                          void act(r.id, 'active', 'Counsellor reactivated.')
                        }
                      >
                        Reactivate
                      </button>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}
