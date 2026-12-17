import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import Companion from '../../companion/Companion'
import { Field, Checkbox, Toggle } from '../../components/Field'
import { meApi } from '../../api/auth'
import { privacyApi } from '../../api/features'
import { errorMessage, fieldErrors } from '../../api/errors'
import { useApp } from '../../store'
import type { ConsentKey } from '../../types'

const CONSENTS: { key: ConsentKey; label: string; description: string; required?: boolean }[] = [
  {
    key: 'core_processing',
    label: 'Core processing',
    description: 'Store your account and the content you create. Required to have an account.',
    required: true,
  },
  {
    key: 'ai_chat',
    label: 'AI chat',
    description:
      'Let Maxi’s AI respond to your messages. Off = chat is disabled, everything else still works.',
  },
  {
    key: 'voice_analysis',
    label: 'Voice analysis',
    description:
      'When you tap the mic, notice the tone of your voice (kept as a label only, audio never stored).',
  },
  {
    key: 'push_notifications',
    label: 'Push notifications',
    description: 'Deliver reminders, alarms and routine prompts to this device.',
  },
  {
    key: 'mood_insights',
    label: 'Mood insights',
    description: 'Show gentle patterns in your check-ins (needs at least 14 of them).',
  },
  {
    key: 'pilot_research',
    label: 'Pilot research',
    description: 'Include anonymised, aggregated numbers in the pilot evaluation.',
  },
]

export default function Onboarding() {
  const { t } = useTranslation()
  const { consents, setConsent, refreshMe, set, trustedContact } = useApp()
  const nav = useNavigate()
  const [step, setStep] = useState(1)
  const [ack, setAck] = useState(false)
  const [ackErr, setAckErr] = useState('')
  const [contact, setContact] = useState({
    name: trustedContact?.name ?? '',
    phone: trustedContact?.phone ?? '',
    relationship: trustedContact?.relationship ?? '',
  })
  const [tz, setTz] = useState(Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Kolkata')

  const [saveError, setSaveError] = useState('')
  const [saving, setSaving] = useState(false)

  const finish = async (skipContact: boolean) => {
    setSaveError('')
    setSaving(true)
    try {
      await meApi.update({ timezone: tz, onboarding_complete: true })
      await Promise.all(
        (Object.keys(consents) as ConsentKey[])
          .filter((key) => key !== 'core_processing')
          .map((key) => privacyApi.setConsent(key, consents[key])),
      )
      if (!skipContact && contact.name && contact.phone) {
        await privacyApi.saveTrustedContact(
          contact.name,
          contact.phone,
          contact.relationship || undefined,
        )
        set('trustedContact', {
          name: contact.name,
          phone: contact.phone,
          relationship: contact.relationship || undefined,
        })
      }
      await refreshMe()
      nav('/home')
    } catch (err) {
      setSaveError(fieldErrors(err).timezone ?? errorMessage(err, t))
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="mx-auto max-w-xl">
      <div className="mb-5 flex justify-center">
        <Companion action={step === 3 ? 'encourage' : 'greet'} size={120} showStatus={false} />
      </div>

      {/* progress */}
      <ol aria-label={`Step ${step} of 3`} className="mb-6 flex justify-center gap-2">
        {[1, 2, 3].map((s) => (
          <li
            key={s}
            className={`h-2 w-12 rounded-full ${s <= step ? 'bg-maxi-600' : 'bg-maxi-100'}`}
          />
        ))}
      </ol>

      <div className="card">
        {step === 1 && (
          <section aria-labelledby="ob1">
            <h1 id="ob1" className="text-xl font-extrabold text-maxi-900">
              Before we begin 💜
            </h1>
            <p className="mt-3 text-sm leading-relaxed text-ink/80">
              Maxi is an <strong>AI companion</strong> — a friendly program, not a person, and{' '}
              <strong>not a doctor or therapist</strong>. Maxi never diagnoses anything and never
              comments on medication. If you are ever in crisis, Maxi will always show you{' '}
              <strong>Tele-MANAS 14416</strong> and <strong>112</strong> first.
            </p>
            <div className="mt-5 rounded-2xl bg-maxi-50 p-4">
              <Checkbox
                label="I understand that Maxi is an AI companion, not a medical professional"
                checked={ack}
                onChange={(e) => {
                  setAck(e.target.checked)
                  setAckErr('')
                }}
              />
              {ackErr && (
                <p className="mt-2 text-xs font-bold text-crisis-700" aria-live="polite">
                  {ackErr}
                </p>
              )}
            </div>
            <div className="mt-5 flex justify-end">
              <button
                className="btn-primary"
                onClick={() => (ack ? setStep(2) : setAckErr('Please confirm to continue.'))}
              >
                Next
              </button>
            </div>
          </section>
        )}

        {step === 2 && (
          <section aria-labelledby="ob2">
            <h1 id="ob2" className="text-xl font-extrabold text-maxi-900">
              Choose what Maxi may do
            </h1>
            <p className="mt-1 text-sm text-ink/60">
              Each is independent and nothing is pre-selected. You can change any of these later in
              the Privacy centre.
            </p>
            <div className="mt-3 divide-y divide-maxi-100">
              {CONSENTS.map((c) => (
                <Toggle
                  key={c.key}
                  label={c.label}
                  description={c.description}
                  required={c.required}
                  checked={consents[c.key]}
                  onChange={(v) => setConsent(c.key, v)}
                />
              ))}
            </div>
            <div className="mt-5 flex justify-between">
              <button className="btn-ghost" onClick={() => setStep(1)}>
                Back
              </button>
              <button className="btn-primary" onClick={() => setStep(3)}>
                Next
              </button>
            </div>
          </section>
        )}

        {step === 3 && (
          <section aria-labelledby="ob3">
            <h1 id="ob3" className="text-xl font-extrabold text-maxi-900">
              A person you trust (optional)
            </h1>
            <p className="mt-1 text-sm text-ink/60">
              Shown in the Help Now panel so you can call or message them in one tap. Maxi never
              contacts them on its own.
            </p>
            <div className="mt-4 space-y-4">
              <Field
                label="Name"
                value={contact.name}
                onChange={(e) => setContact((c) => ({ ...c, name: e.target.value }))}
                placeholder="e.g. Amma"
              />
              <Field
                label="Phone"
                type="tel"
                value={contact.phone}
                onChange={(e) => setContact((c) => ({ ...c, phone: e.target.value }))}
                placeholder="+91XXXXXXXXXX"
                hint="Indian mobile numbers are stored as +91…"
              />
              <Field
                label="Relationship (optional)"
                value={contact.relationship}
                onChange={(e) => setContact((c) => ({ ...c, relationship: e.target.value }))}
                placeholder="Mother, friend…"
              />
              <Field
                label="Time zone"
                value={tz}
                onChange={(e) => setTz(e.target.value)}
                hint="Preselected from your browser."
              />
            </div>
            {saveError && (
              <p
                role="alert"
                className="mt-4 rounded-2xl bg-crisis-50 px-4 py-2 text-sm font-bold text-crisis-700"
              >
                {saveError} Press Finish to try again.
              </p>
            )}
            <div className="mt-5 flex items-center justify-between">
              <button className="btn-ghost" onClick={() => setStep(2)}>
                Back
              </button>
              <div className="flex gap-2">
                <button
                  className="btn-secondary"
                  onClick={() => void finish(true)}
                  disabled={saving}
                >
                  Skip
                </button>
                <button
                  className="btn-primary"
                  onClick={() => void finish(false)}
                  disabled={saving}
                >
                  Finish
                </button>
              </div>
            </div>
          </section>
        )}
      </div>
    </div>
  )
}
