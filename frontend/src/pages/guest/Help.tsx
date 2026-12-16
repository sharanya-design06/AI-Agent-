import { useState } from 'react'
import { Link } from 'react-router-dom'

function MiniBreathing() {
  const [running, setRunning] = useState(false)
  return (
    <div className="card text-center">
      <h2 className="font-extrabold text-maxi-800">Breathe with me</h2>
      <p className="mt-1 text-sm text-ink/60">Runs right here in your browser. Nothing is saved.</p>
      <div className="mx-auto my-6 flex h-40 items-center justify-center">
        <div
          className={`flex size-32 items-center justify-center rounded-full bg-gradient-to-br from-calm-300 to-maxi-400 text-sm font-extrabold text-white ${running ? 'breath-animate' : ''}`}
          style={{ ['--breath-cycle' as string]: '12s' }}
          aria-live="polite"
        >
          {running ? 'In… hold… out' : 'Ready'}
        </div>
      </div>
      <button
        onClick={() => setRunning((r) => !r)}
        className={running ? 'btn-secondary' : 'btn-calm'}
      >
        {running ? 'Stop' : 'Start breathing'}
      </button>
    </div>
  )
}

const GROUND_STEPS = [
  '5 things you can see 👀',
  '4 things you can feel ✋',
  '3 things you can hear 👂',
  '2 things you can smell 👃',
  '1 thing you can taste 👅',
]

function MiniGrounding() {
  const [step, setStep] = useState(-1)
  return (
    <div className="card text-center">
      <h2 className="font-extrabold text-maxi-800">5-4-3-2-1 grounding</h2>
      <p className="mt-1 text-sm text-ink/60">
        Bring yourself back to the present, one sense at a time.
      </p>
      <div
        className="my-6 flex h-40 items-center justify-center rounded-2xl bg-maxi-50 px-4 text-lg font-extrabold text-maxi-800"
        aria-live="polite"
      >
        {step === -1
          ? 'Tap start when you are ready'
          : step >= GROUND_STEPS.length
            ? 'Well done. You did it. 💜'
            : GROUND_STEPS[step]}
      </div>
      {step === -1 ? (
        <button onClick={() => setStep(0)} className="btn-calm">
          Start grounding
        </button>
      ) : step >= GROUND_STEPS.length ? (
        <button onClick={() => setStep(-1)} className="btn-secondary">
          Start again
        </button>
      ) : (
        <div className="flex justify-center gap-3">
          <button
            onClick={() => setStep((s) => s - 1)}
            className="btn-secondary"
            disabled={step === 0}
          >
            Back
          </button>
          <button onClick={() => setStep((s) => s + 1)} className="btn-primary">
            Next
          </button>
        </div>
      )}
    </div>
  )
}

export default function Help() {
  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <header className="text-center">
        <h1 className="text-3xl font-extrabold text-maxi-900">You deserve support, right now</h1>
        <p className="mt-2 text-ink/70">
          No account needed. This page works even when you are offline.
        </p>
      </header>

      <section aria-label="Emergency contacts" className="grid gap-3 sm:grid-cols-2">
        <a href="tel:14416" className="card !bg-crisis-50 text-center transition hover:shadow-lift">
          <p className="text-sm font-bold text-crisis-700">Tele-MANAS mental health helpline</p>
          <p className="my-1 text-4xl font-extrabold text-crisis-700">14416</p>
          <p className="text-xs text-ink/60">Free · 24×7 · multiple languages — tap to call</p>
        </a>
        <a href="tel:112" className="card !bg-crisis-50 text-center transition hover:shadow-lift">
          <p className="text-sm font-bold text-crisis-700">Emergency services</p>
          <p className="my-1 text-4xl font-extrabold text-crisis-700">112</p>
          <p className="text-xs text-ink/60">For any emergency — tap to call</p>
        </a>
      </section>

      <div className="grid gap-6 md:grid-cols-2">
        <MiniBreathing />
        <MiniGrounding />
      </div>

      <p className="text-center text-sm text-ink/60">
        <Link to="/" className="link">
          ← Back to Maxi
        </Link>
      </p>
    </div>
  )
}
