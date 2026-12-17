import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { meApi } from '../../api/auth'
import { privacyApi } from '../../api/features'
import { errorMessage, fieldErrors } from '../../api/errors'
import { useApp } from '../../store'
import { Field, Toggle, Checkbox } from '../../components/Field'

export default function Settings() {
  const { t } = useTranslation()
  const app = useApp()
  const nav = useNavigate()
  const [name, setName] = useState(app.displayName)
  const [tz, setTz] = useState(app.timeZone)
  const [lang] = useState('English')
  const [sound, setSound] = useState(!app.muted)
  const [push, setPush] = useState(app.consents.push_notifications)
  const [pushText, setPushText] = useState(false)
  const [contact, setContact] = useState({
    name: app.trustedContact?.name ?? '',
    phone: app.trustedContact?.phone ?? '',
    relationship: app.trustedContact?.relationship ?? '',
  })
  const [pw, setPw] = useState({ current: '', next: '', confirm: '' })
  const [pwMsg, setPwMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const [toast, setToast] = useState(false)
  const [deact, setDeact] = useState(false)
  const [deactPw, setDeactPw] = useState('')
  const [deactError, setDeactError] = useState('')

  useEffect(() => {
    privacyApi
      .trustedContact()
      .then((row) =>
        setContact({
          name: row?.name ?? '',
          phone: row?.phone ?? '',
          relationship: row?.relationship ?? '',
        }),
      )
      .catch(() => undefined)
  }, [])

  const save = async () => {
    try {
      await meApi.update({
        display_name: name.trim().slice(0, 40),
        timezone: tz,
        companion_sound: sound,
        push_show_text: pushText,
      })
      await privacyApi.setConsent('push_notifications', push)
      if (contact.name && contact.phone) {
        await privacyApi.saveTrustedContact(
          contact.name,
          contact.phone,
          contact.relationship || undefined,
        )
      } else {
        await apiDeleteTrustedContact()
      }
      app.set('displayName', name.trim().slice(0, 40))
      app.set('timeZone', tz)
      app.set('muted', !sound)
      app.setConsent('push_notifications', push)
      app.set(
        'trustedContact',
        contact.name && contact.phone
          ? {
              name: contact.name,
              phone: contact.phone,
              relationship: contact.relationship || undefined,
            }
          : null,
      )
      setToast(true)
      setTimeout(() => setToast(false), 1800)
    } catch {
      setToast(false)
    }
  }

  const apiDeleteTrustedContact = async () => {
    try {
      await privacyApi.deleteTrustedContact()
    } catch {
      // A missing contact is already the desired state.
    }
  }

  const changePw = async () => {
    if (!pw.current) return setPwMsg({ ok: false, text: 'Enter your current password.' })
    if (pw.next.length < 10)
      return setPwMsg({ ok: false, text: 'New password must be at least 10 characters.' })
    if (pw.next !== pw.confirm) return setPwMsg({ ok: false, text: 'New passwords do not match.' })
    try {
      await meApi.changePassword(pw.current, pw.next, pw.confirm)
      setPw({ current: '', next: '', confirm: '' })
      setPwMsg({ ok: true, text: 'Password changed. Other sessions have been signed out.' })
    } catch (err) {
      const fields = fieldErrors(err)
      setPwMsg({
        ok: false,
        text:
          fields.current_password ??
          fields.new_password ??
          fields.confirm_password ??
          errorMessage(err, t),
      })
    }
  }

  const deactivate = async () => {
    setDeactError('')
    try {
      await meApi.deactivate(deactPw)
      await app.signOut()
      nav('/')
    } catch (err) {
      setDeactError(fieldErrors(err).password ?? errorMessage(err, t))
    }
  }

  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <h1 className="text-2xl font-extrabold text-maxi-900">Settings ⚙️</h1>

      <section className="card space-y-4" aria-label="Profile">
        <h2 className="font-extrabold text-maxi-800">Profile</h2>
        <Field
          label="Display name"
          maxLength={40}
          value={name}
          onChange={(e) => setName(e.target.value)}
          hint="Only you ever see this."
        />
        <Field label="Time zone" value={tz} onChange={(e) => setTz(e.target.value)} />
        <div>
          <label htmlFor="s-lang" className="label">
            Language
          </label>
          <select id="s-lang" className="field" value={lang} disabled>
            <option>English</option>
            <option disabled>हिन्दी (coming soon)</option>
          </select>
        </div>
      </section>

      <section className="card" aria-label="Sound and notifications">
        <h2 className="font-extrabold text-maxi-800">Sound & notifications</h2>
        <div className="divide-y divide-maxi-100">
          <Toggle
            label="Companion sound"
            description="Maxi’s short voice clips."
            checked={sound}
            onChange={setSound}
          />
          <Toggle
            label="Push notifications"
            description="Reminders, alarms and routine prompts on this device."
            checked={push}
            onChange={setPush}
          />
          {push && (
            <div className="py-3">
              <Checkbox
                label="Show the reminder text inside notifications (off = just “You have a reminder”)"
                checked={pushText}
                onChange={(e) => setPushText(e.target.checked)}
              />
            </div>
          )}
        </div>
      </section>

      <section className="card space-y-4" aria-label="Trusted contact">
        <h2 className="font-extrabold text-maxi-800">Trusted contact</h2>
        <p className="text-sm text-ink/60">
          One person you trust, shown in Help Now. Maxi never contacts them by itself.
        </p>
        <Field
          label="Name"
          maxLength={60}
          value={contact.name}
          onChange={(e) => setContact((c) => ({ ...c, name: e.target.value }))}
        />
        <Field
          label="Phone"
          type="tel"
          value={contact.phone}
          onChange={(e) => setContact((c) => ({ ...c, phone: e.target.value }))}
          hint="Stored as +91… for Indian numbers."
        />
        <Field
          label="Relationship (optional)"
          maxLength={30}
          value={contact.relationship}
          onChange={(e) => setContact((c) => ({ ...c, relationship: e.target.value }))}
        />
      </section>

      <button className="btn-primary w-full" onClick={() => void save()}>
        Save settings
      </button>

      <section className="card space-y-4" aria-label="Change password">
        <h2 className="font-extrabold text-maxi-800">Change password</h2>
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
          hint="10–128 characters."
        />
        <Field
          label="Confirm new password"
          type="password"
          value={pw.confirm}
          onChange={(e) => setPw((p) => ({ ...p, confirm: e.target.value }))}
        />
        {pwMsg && (
          <p
            aria-live="polite"
            className={`rounded-2xl px-4 py-2 text-sm font-bold ${pwMsg.ok ? 'bg-calm-50 text-calm-700' : 'bg-crisis-50 text-crisis-700'}`}
          >
            {pwMsg.text}
          </p>
        )}
        <button className="btn-secondary w-full" onClick={() => void changePw()}>
          Change password
        </button>
      </section>

      <section
        className="card space-y-3 !border-2 !border-crisis-500/30"
        aria-label="Deactivate account"
      >
        <h2 className="font-extrabold text-crisis-700">Deactivate account</h2>
        <p className="text-sm text-ink/60">
          Puts your account to sleep. Your data stays encrypted and you can reactivate by logging in
          again. (To erase everything instead, use the Privacy centre.)
        </p>
        {deact ? (
          <>
            <Field
              label="Confirm with your password"
              type="password"
              value={deactPw}
              onChange={(e) => setDeactPw(e.target.value)}
              error={deactError}
            />
            <div className="flex gap-2">
              <button className="btn-ghost flex-1" onClick={() => setDeact(false)}>
                Cancel
              </button>
              <button
                className="btn-danger flex-1"
                disabled={!deactPw}
                onClick={() => void deactivate()}
              >
                Deactivate and log out
              </button>
            </div>
          </>
        ) : (
          <button className="btn-danger" onClick={() => setDeact(true)}>
            Deactivate account…
          </button>
        )}
      </section>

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
