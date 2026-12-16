import { Link } from 'react-router-dom'
import Companion from '../../companion/Companion'
import { Disclaimer } from '../../components/Shell'
import { useApp } from '../../store'

const FEATURES = [
  {
    icon: '💬',
    title: 'Talk it out',
    body: 'A friendly AI companion that listens, reflects and suggests small coping steps — day or night.',
  },
  {
    icon: '📊',
    title: 'Track your mood',
    body: 'Five faces, ten seconds a day. See gentle patterns across weeks, never judgements.',
  },
  {
    icon: '🫁',
    title: 'Breathe & ground',
    body: 'Guided box breathing, 4-7-8 and 5-4-3-2-1 grounding for stressful moments.',
  },
  {
    icon: '🗓️',
    title: 'Stay on top of things',
    body: 'Reminders, alarms, to-dos and routines — just type "remind me tomorrow at 6 pm".',
  },
  {
    icon: '📓',
    title: 'Private journal',
    body: 'Encrypted per user. Never read by the AI, counsellors or admins.',
  },
  {
    icon: '🔐',
    title: 'You stay in control',
    body: 'Item-by-item consent, export everything, delete everything. One click each.',
  },
]

export default function Landing() {
  const { set } = useApp()
  return (
    <div className="space-y-14">
      {/* Hero */}
      <section className="grid items-center gap-8 md:grid-cols-2">
        <div className="order-2 space-y-5 md:order-1">
          <span className="chip bg-calm-100 text-calm-700">For college students 🎓</span>
          <h1 className="text-4xl font-extrabold leading-tight text-maxi-900 sm:text-5xl">
            Meet <span className="text-maxi-600">Maxi</span>, your wellness companion
          </h1>
          <p className="max-w-prose text-lg text-ink/70">
            Exams, deadlines, late nights — college is a lot. Maxi helps you check in with yourself,
            breathe through the tough moments and keep your days on track.
          </p>
          <Disclaimer className="max-w-md !text-left" />
          <div className="flex flex-wrap gap-3 pt-1">
            <Link to="/register" className="btn-primary text-base">
              Create your free account
            </Link>
            <Link to="/login" className="btn-secondary text-base">
              Log in
            </Link>
          </div>
          <p className="text-sm">
            <Link to="/about" className="link">
              How your data is protected →
            </Link>
          </p>
        </div>
        <div className="order-1 flex justify-center md:order-2">
          <div className="rounded-[3rem] bg-gradient-to-br from-maxi-100 to-calm-100 p-10 shadow-soft">
            <Companion action="greet" size={220} />
          </div>
        </div>
      </section>

      {/* Features */}
      <section aria-labelledby="features">
        <h2 id="features" className="mb-6 text-center text-2xl font-extrabold text-maxi-900">
          Small tools for heavy days
        </h2>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {FEATURES.map((f) => (
            <div key={f.title} className="card">
              <div className="mb-2 text-3xl" aria-hidden="true">
                {f.icon}
              </div>
              <h3 className="mb-1 font-extrabold text-maxi-800">{f.title}</h3>
              <p className="text-sm text-ink/70">{f.body}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Safety strip */}
      <section className="card !bg-crisis-50 text-center">
        <h2 className="text-lg font-extrabold text-crisis-700">Need help right now?</h2>
        <p className="mx-auto mt-1 max-w-xl text-sm text-ink/70">
          Help is always one tap away — even without an account, even offline. Maxi never diagnoses
          and never comments on medication.
        </p>
        <div className="mt-4 flex flex-wrap justify-center gap-3">
          <button onClick={() => set('helpOpen', true)} className="btn-danger">
            Open Help Now
          </button>
          <Link to="/help" className="btn-secondary">
            Public help page
          </Link>
        </div>
      </section>
    </div>
  )
}
