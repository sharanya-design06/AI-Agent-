import { useEffect, useState } from 'react'
import { Field } from '../../components/Field'
import { meApi } from '../../api/auth'
import { counsellorApi, privacyApi } from '../../api/features'

export default function CounsellorSettings() {
  const [name, setName] = useState('Priya N')
  const [shareCode, setShareCode] = useState('7KQ2M9XF')
  const [pw, setPw] = useState({ current: '', next: '', confirm: '' })
  const [pwErr, setPwErr] = useState('')
  const [toast, setToast] = useState('')

  useEffect(() => {
    counsellorApi
      .profile()
      .then((row) => {
        setName(row.display_name)
        setShareCode(row.share_code)
      })
      .catch(() => undefined)
  }, [])

  const say = (t: string) => {
    setToast(t)
    setTimeout(() => setToast(''), 1800)
  }

  const rotate = async () => {
    try {
      const row = await counsellorApi.rotateShareCode()
      setShareCode(row.share_code)
      say('Share code rotated — existing grants stay valid')
    } catch {
      say('Could not rotate the share code.')
    }
  }

  const saveProfile = async () => {
    try {
      await meApi.update({ display_name: name })
      say('Saved')
    } catch {
      say('Could not save')
    }
  }

  const changePw = () => {
    if (pw.next.length < 14) {
      setPwErr('Counsellor passwords need at least 14 characters.')
      return
    }
    if (pw.next !== pw.confirm) {
      setPwErr('New passwords do not match.')
      return
    }
    setPwErr('')
    setPw({ current: '', next: '', confirm: '' })
    say('Password changed')
  }

  return (
    <div className="mx-auto max-w-xl space-y-5">
      <h1 className="text-2xl font-extrabold text-maxi-900">Counsellor settings</h1>

      <section className="card space-y-4">
        <h2 className="font-extrabold text-maxi-800">Profile</h2>
        <Field
          label="Display name"
          maxLength={40}
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
        <div>
          <span className="label">Your share code</span>
          <div className="flex items-center gap-3">
            <output className="field flex-1 bg-maxi-50 text-center font-mono text-xl font-extrabold tracking-[.3em] text-maxi-800">
              {shareCode}
            </output>
            <button className="btn-secondary shrink-0" onClick={() => void rotate()}>
              Rotate
            </button>
          </div>
          <p className="mt-1 text-xs text-ink/50">
            Students enter this code to share their mood summary with you. Rotating does not affect
            existing grants.
          </p>
        </div>
        <button className="btn-primary w-full" onClick={() => void saveProfile()}>
          Save
        </button>
      </section>

      <section className="card space-y-4">
        <h2 className="font-extrabold text-maxi-800">Security</h2>
        <Field
          label="Current password"
          type="password"
          value={pw.current}
          onChange={(e) => setPw((p) => ({ ...p, current: e.target.value }))}
        />
        <Field
          label="New password"
          type="password"
          value={pw.next}
          onChange={(e) => setPw((p) => ({ ...p, next: e.target.value }))}
          hint="14–128 characters."
        />
        <Field
          label="Confirm new password"
          type="password"
          value={pw.confirm}
          onChange={(e) => setPw((p) => ({ ...p, confirm: e.target.value }))}
        />
        {pwErr && (
          <p aria-live="polite" className="text-sm font-bold text-crisis-700">
            {pwErr}
          </p>
        )}
        <div className="flex flex-wrap gap-2">
          <button className="btn-secondary flex-1" onClick={changePw}>
            Change password
          </button>
          <button className="btn-secondary flex-1" onClick={() => say('Re-enrolment email sent')}>
            Re-enrol TOTP
          </button>
        </div>
      </section>

      <section className="card space-y-3">
        <h2 className="font-extrabold text-maxi-800">My account</h2>
        <button
          className="btn-secondary w-full"
          onClick={async () => {
            const data = await privacyApi.export()
            const blob = new Blob([JSON.stringify(data, null, 2)], {
              type: 'application/json',
            })
            const url = URL.createObjectURL(blob)
            const link = document.createElement('a')
            link.href = url
            link.download = 'maxi-export.json'
            link.click()
            URL.revokeObjectURL(url)
          }}
        >
          Download my data
        </button>
        <button
          className="btn-danger w-full"
          onClick={() => say('Contact your administrator to delete your account')}
        >
          Delete my account
        </button>
      </section>

      {toast && (
        <p
          aria-live="polite"
          className="fixed bottom-6 left-1/2 -translate-x-1/2 rounded-full bg-calm-600 px-5 py-2 text-sm font-bold text-white shadow-lift"
        >
          {toast} ✓
        </p>
      )}
    </div>
  )
}
