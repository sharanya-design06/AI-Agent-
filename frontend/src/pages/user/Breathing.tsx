import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import Companion from '../../companion/Companion'
import { useApp } from '../../store'
import { exerciseApi } from '../../api/features'

const PATTERNS = [
  {
    id: 'box',
    name: 'Box 4-4-4-4',
    phases: [
      ['Breathe in', 4],
      ['Hold', 4],
      ['Breathe out', 4],
      ['Hold', 4],
    ] as [string, number][],
  },
  {
    id: '478',
    name: '4-7-8',
    phases: [
      ['Breathe in', 4],
      ['Hold', 7],
      ['Breathe out', 8],
    ] as [string, number][],
  },
  {
    id: 'simple',
    name: 'Simple 4-6',
    phases: [
      ['Breathe in', 4],
      ['Breathe out', 6],
    ] as [string, number][],
  },
]
const DURATIONS = [1, 3, 5] as const

export default function Breathing() {
  const { set } = useApp()
  const nav = useNavigate()
  const [pattern, setPattern] = useState(PATTERNS[0])
  const [minutes, setMinutes] = useState<(typeof DURATIONS)[number]>(3)
  const [sound, setSound] = useState(true)
  const [state, setState] = useState<'setup' | 'running' | 'paused' | 'done'>('setup')
  const [phaseIdx, setPhaseIdx] = useState(0)
  const [remaining, setRemaining] = useState(0)
  const phaseLeft = useRef(0)
  const completedRef = useRef(false)
  const [exerciseId, setExerciseId] = useState('')

  const cycleSeconds = pattern.phases.reduce((a, [, s]) => a + s, 0)

  useEffect(() => {
    exerciseApi
      .list()
      .then((rows) => {
        const exercise = rows.find((row) => row.type === 'breathing')
        if (exercise) setExerciseId(exercise.id)
      })
      .catch(() => undefined)
  }, [])

  useEffect(() => {
    if (state !== 'done' || !exerciseId || completedRef.current) return
    completedRef.current = true
    void exerciseApi.complete(exerciseId, true, minutes * 60)
  }, [state, exerciseId, minutes])

  useEffect(() => {
    if (state !== 'running') return
    const t = setInterval(() => {
      setRemaining((r) => {
        if (r <= 1) {
          setState('done')
          set('companionAction', 'celebrate')
          return 0
        }
        return r - 1
      })
      phaseLeft.current -= 1
      if (phaseLeft.current <= 0) {
        setPhaseIdx((i) => {
          const next = (i + 1) % pattern.phases.length
          phaseLeft.current = pattern.phases[next][1]
          return next
        })
      }
    }, 1000)
    return () => clearInterval(t)
  }, [state, pattern, set])

  const start = () => {
    completedRef.current = false
    setRemaining(minutes * 60)
    setPhaseIdx(0)
    phaseLeft.current = pattern.phases[0][1]
    setState('running')
    set('companionAction', 'guide_breathing')
  }
  const stop = () => {
    setState('setup')
    set('companionAction', 'idle')
  }

  if (state === 'done') {
    return (
      <div className="mx-auto max-w-md space-y-5 text-center">
        <Companion action="celebrate" size={150} />
        <h1 className="text-2xl font-extrabold text-maxi-900">Nicely done 🌿</h1>
        <p className="text-ink/70">
          You gave yourself {minutes} minute{minutes > 1 ? 's' : ''} of calm. How do you feel now?
        </p>
        <div className="flex justify-center gap-2">
          {['😌 Calmer', '😐 The same', '😕 Still tense'].map((o) => (
            <button key={o} className="btn-secondary" onClick={() => nav('/home')}>
              {o}
            </button>
          ))}
        </div>
        <p className="text-sm">
          <Link to="/home" className="link">
            Skip
          </Link>
        </p>
      </div>
    )
  }

  if (state === 'running' || state === 'paused') {
    const [label] = pattern.phases[phaseIdx]
    return (
      <div className="mx-auto flex max-w-md flex-col items-center gap-6 py-6 text-center">
        <p className="text-sm font-bold text-ink/50">
          {pattern.name} · {Math.floor(remaining / 60)}:{String(remaining % 60).padStart(2, '0')}{' '}
          left
        </p>
        <div className="relative flex size-72 items-center justify-center">
          <div
            className={`absolute inset-0 rounded-full bg-gradient-to-br from-calm-200 to-maxi-300 ${state === 'running' ? 'breath-animate' : ''}`}
            style={{ ['--breath-cycle' as string]: `${cycleSeconds}s` }}
          />
          <p aria-live="assertive" className="relative text-2xl font-extrabold text-maxi-900">
            {label}
          </p>
        </div>
        <Companion action="guide_breathing" size={100} />
        <div className="flex gap-2">
          {state === 'running' ? (
            <button className="btn-secondary" onClick={() => setState('paused')}>
              Pause
            </button>
          ) : (
            <button className="btn-primary" onClick={() => setState('running')}>
              Resume
            </button>
          )}
          <button className="btn-ghost" onClick={stop}>
            Stop
          </button>
          <button className="btn-ghost" aria-pressed={sound} onClick={() => setSound((s) => !s)}>
            {sound ? '🔊 Sound on' : '🔇 Sound off'}
          </button>
        </div>
      </div>
    )
  }

  return (
    <div className="mx-auto max-w-md space-y-6">
      <header className="text-center">
        <Companion action="guide_breathing" size={120} showStatus={false} />
        <h1 className="mt-2 text-2xl font-extrabold text-maxi-900">Guided breathing</h1>
        <p className="mt-1 text-sm text-ink/60">Maxi will breathe with you the whole time.</p>
      </header>

      <fieldset className="card">
        <legend className="label px-1">Pattern</legend>
        <div className="grid gap-2">
          {PATTERNS.map((p) => (
            <button
              key={p.id}
              aria-pressed={pattern.id === p.id}
              onClick={() => setPattern(p)}
              className={`rounded-2xl border-2 px-4 py-3 text-left font-bold transition ${pattern.id === p.id ? 'border-maxi-600 bg-maxi-50 text-maxi-800' : 'border-maxi-100 hover:border-maxi-300'}`}
            >
              {p.name}
              <span className="block text-xs font-normal text-ink/50">
                {p.phases.map(([l, s]) => `${l} ${s}s`).join(' · ')}
              </span>
            </button>
          ))}
        </div>
      </fieldset>

      <fieldset className="card">
        <legend className="label px-1">Duration</legend>
        <div className="flex gap-2">
          {DURATIONS.map((d) => (
            <button
              key={d}
              aria-pressed={minutes === d}
              onClick={() => setMinutes(d)}
              className={`flex-1 rounded-2xl border-2 px-4 py-3 font-bold transition ${minutes === d ? 'border-maxi-600 bg-maxi-50 text-maxi-800' : 'border-maxi-100 hover:border-maxi-300'}`}
            >
              {d} min
            </button>
          ))}
        </div>
      </fieldset>

      <button className="btn-primary w-full text-base" onClick={start}>
        Start
      </button>
      <p className="text-center text-sm">
        <Link to="/home" className="link">
          ← Back
        </Link>
      </p>
    </div>
  )
}
