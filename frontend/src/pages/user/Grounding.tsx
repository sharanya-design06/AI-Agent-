import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import Companion from '../../companion/Companion'
import { useApp } from '../../store'
import { exerciseApi } from '../../api/features'

const STEPS = [
  { count: 5, sense: 'see', emoji: '👀', prompt: 'Look around. Name 5 things you can see.' },
  {
    count: 4,
    sense: 'feel',
    emoji: '✋',
    prompt: 'Notice 4 things you can feel — your feet, the chair, the air.',
  },
  { count: 3, sense: 'hear', emoji: '👂', prompt: 'Listen. Name 3 things you can hear.' },
  { count: 2, sense: 'smell', emoji: '👃', prompt: 'Breathe in. Name 2 things you can smell.' },
  { count: 1, sense: 'taste', emoji: '👅', prompt: 'Finally, 1 thing you can taste.' },
]

export default function Grounding() {
  const { set } = useApp()
  const [step, setStep] = useState(-1)
  const [notes, setNotes] = useState<string[]>(['', '', '', '', ''])
  const [exerciseId, setExerciseId] = useState('')
  const completedRef = useRef(false)

  useEffect(() => {
    exerciseApi
      .list()
      .then((rows) => {
        const exercise = rows.find((row) => row.type === 'grounding')
        if (exercise) setExerciseId(exercise.id)
      })
      .catch(() => undefined)
  }, [])

  useEffect(() => {
    if (step < STEPS.length || !exerciseId || completedRef.current) return
    completedRef.current = true
    void exerciseApi.complete(exerciseId, true, 0)
  }, [step, exerciseId])

  if (step === -1) {
    return (
      <div className="mx-auto max-w-md space-y-5 text-center">
        <Companion action="comfort" size={130} />
        <h1 className="text-2xl font-extrabold text-maxi-900">5-4-3-2-1 grounding</h1>
        <p className="text-ink/70">
          A gentle way to come back to the present using your five senses. Take it at your own pace.
        </p>
        <p className="rounded-2xl bg-maxi-50 px-4 py-2 text-xs text-ink/60">
          Anything you type here stays in your browser only — it is never sent anywhere.
        </p>
        <button
          className="btn-primary w-full"
          onClick={() => {
            completedRef.current = false
            setStep(0)
            set('companionAction', 'comfort')
          }}
        >
          Start
        </button>
        <p className="text-sm">
          <Link to="/home" className="link">
            ← Back
          </Link>
        </p>
      </div>
    )
  }

  if (step >= STEPS.length) {
    return (
      <div className="mx-auto max-w-md space-y-5 text-center">
        <Companion action="celebrate" size={140} />
        <h1 className="text-2xl font-extrabold text-maxi-900">You made it 💜</h1>
        <p className="text-ink/70">
          You walked yourself back to this moment. That takes real strength.
        </p>
        <div className="flex justify-center gap-2">
          <Link to="/home" className="btn-primary">
            Back to Maxi
          </Link>
          <button
            className="btn-secondary"
            onClick={() => {
              setStep(-1)
              setNotes(['', '', '', '', ''])
            }}
          >
            Do it again
          </button>
        </div>
      </div>
    )
  }

  const s = STEPS[step]
  return (
    <div className="mx-auto max-w-md space-y-5">
      <ol aria-label={`Step ${step + 1} of 5`} className="flex justify-center gap-2">
        {STEPS.map((x, i) => (
          <li
            key={x.sense}
            className={`h-2 w-10 rounded-full ${i <= step ? 'bg-calm-500' : 'bg-maxi-100'}`}
          />
        ))}
      </ol>

      <div className="card text-center">
        <p className="text-5xl" aria-hidden="true">
          {s.emoji}
        </p>
        <h1 className="mt-2 text-3xl font-extrabold text-maxi-900">
          {s.count} thing{s.count > 1 ? 's' : ''} you can {s.sense}
        </h1>
        <p className="mt-2 text-ink/70">{s.prompt}</p>
        <label htmlFor="ground-note" className="label mt-5 text-left">
          Jot them here if it helps (optional)
        </label>
        <textarea
          id="ground-note"
          className="field min-h-24 resize-y"
          value={notes[step]}
          onChange={(e) => setNotes((n) => n.map((v, i) => (i === step ? e.target.value : v)))}
          placeholder="Stays on this device only…"
        />
      </div>

      <div className="flex justify-between">
        <button className="btn-ghost" onClick={() => setStep((x) => x - 1)} disabled={step === 0}>
          Back
        </button>
        <div className="flex gap-2">
          <Link to="/home" className="btn-ghost">
            Exit
          </Link>
          <button className="btn-primary" onClick={() => setStep((x) => x + 1)}>
            {step === STEPS.length - 1 ? 'Finish' : 'Next'}
          </button>
        </div>
      </div>
    </div>
  )
}
