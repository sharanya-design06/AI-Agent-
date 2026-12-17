import { Link } from 'react-router-dom'

const SECTIONS = [
  {
    title: 'Safety by design',
    icon: '🛡️',
    items: [
      'Every message passes a crisis gate before anything else. If it triggers, Maxi immediately shows Tele-MANAS 14416 and 112 — and the message is never stored.',
      'Maxi never diagnoses a condition and never comments on medication. Ever.',
      'The Help Now button is on every screen, in every account state, and the public help page works offline.',
    ],
  },
  {
    title: 'Privacy by design',
    icon: '🔒',
    items: [
      'Built for the DPDP Act 2023: item-by-item consent, nothing preselected, plain-language descriptions.',
      'Your chat, journal, reminders and contacts are encrypted with a key that is yours alone.',
      'A privacy filter strips phone numbers, emails, Aadhaar-style numbers and more before anything reaches the AI.',
      'One-click export of all your data, and one-click deletion that is irreversible and complete.',
    ],
  },
  {
    title: 'What Maxi is not',
    icon: '⚠️',
    items: [
      'Maxi is not a doctor, therapist or emergency service, and it is not clinically validated.',
      'Counsellors (if you choose to share) see only your mood summary — never notes, chat or journal.',
      'Admins can never read your content. They can only manage account status.',
    ],
  },
]

export default function About() {
  return (
    <div className="mx-auto max-w-3xl space-y-8">
      <header className="text-center">
        <h1 className="text-3xl font-extrabold text-maxi-900">About, safety & privacy</h1>
        <p className="mt-2 text-ink/70">How Maxi is built to keep you safe and in control.</p>
      </header>

      {SECTIONS.map((s) => (
        <section key={s.title} className="card">
          <h2 className="mb-3 flex items-center gap-2 text-xl font-extrabold text-maxi-800">
            <span aria-hidden="true">{s.icon}</span> {s.title}
          </h2>
          <ul className="space-y-2 text-sm text-ink/80">
            {s.items.map((it, i) => (
              <li key={i} className="flex gap-2">
                <span className="text-calm-500" aria-hidden="true">
                  ●
                </span>{' '}
                {it}
              </li>
            ))}
          </ul>
        </section>
      ))}

      <section className="card !bg-maxi-50">
        <h2 className="font-extrabold text-maxi-800">Grievance contact</h2>
        <p className="mt-1 text-sm text-ink/70">
          Questions or complaints about your data? Write to the grievance officer at{' '}
          <span className="font-bold">grievance@maxi.app</span>. We respond within the timelines of
          the DPDP Act 2023, aiming to respond within 30 days.
        </p>
      </section>

      <div className="flex flex-wrap justify-center gap-3">
        <Link to="/register" className="btn-primary">
          Register
        </Link>
        <Link to="/privacy" className="btn-secondary">
          Privacy policy
        </Link>
        <Link to="/terms" className="btn-secondary">
          Terms of use
        </Link>
      </div>
    </div>
  )
}
