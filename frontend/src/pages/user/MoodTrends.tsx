import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { LineChart, BarChart } from '../../components/Charts'
import { FACE_EMOJI } from '../../components/faces'
import { useApp } from '../../store'
import { moodApi, toMood } from '../../api/features'
import MoodCheckinDialog from './MoodCheckinDialog'

const RANGES = [7, 30, 90] as const

export default function MoodTrends() {
  const { moods, set, consents } = useApp()
  const [range, setRange] = useState<(typeof RANGES)[number]>(30)
  const [showCheckin, setShowCheckin] = useState(false)
  const [confirmAll, setConfirmAll] = useState(false)

  const [now] = useState(() => Date.now())

  useEffect(() => {
    moodApi
      .list(90)
      .then((rows) => set('moods', rows.map(toMood)))
      .catch(() => undefined)
  }, [set])

  const inRange = useMemo(() => {
    const cutoff = now - range * 86400_000
    return moods
      .filter((m) => new Date(m.at).getTime() >= cutoff)
      .sort((a, b) => a.at.localeCompare(b.at))
  }, [moods, range, now])

  const daily = useMemo(() => {
    const byDay = new Map<string, number[]>()
    inRange.forEach((m) => {
      const d = new Date(m.at).toLocaleDateString([], { day: 'numeric', month: 'short' })
      byDay.set(d, [...(byDay.get(d) ?? []), m.score])
    })
    return [...byDay.entries()].map(([x, scores]) => ({
      x,
      y: scores.reduce((a, b) => a + b, 0) / scores.length,
    }))
  }, [inRange])

  const faceCounts = useMemo(
    () =>
      [1, 2, 3, 4, 5].map((s) => ({
        x: FACE_EMOJI[s],
        y: inRange.filter((m) => m.score === s).length,
      })),
    [inRange],
  )

  const weekday = useMemo(() => {
    const names = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
    return names.map((x, d) => {
      const scores = inRange.filter((m) => new Date(m.at).getDay() === d).map((m) => m.score)
      return {
        x,
        y: scores.length ? +(scores.reduce((a, b) => a + b, 0) / scores.length).toFixed(1) : 0,
      }
    })
  }, [inRange])

  const insight = useMemo(() => {
    if (!consents.mood_insights || moods.length < 14) return null
    const overall = inRange.reduce((a, m) => a + m.score, 0) / Math.max(inRange.length, 1)
    const low = weekday.filter((w) => w.y > 0 && overall - w.y >= 0.8)
    if (low.length) return `Your check-ins tend to be lower on ${low.map((w) => w.x)[0]}days.`
    return 'Your mood has been fairly steady across the week. Keep checking in!'
  }, [consents.mood_insights, moods.length, inRange, weekday])

  const remove = async (id: string) => {
    try {
      await moodApi.delete(id)
      set(
        'moods',
        moods.filter((m) => m.id !== id),
      )
    } catch {
      // Keep the existing row visible so the user can retry.
    }
  }

  if (moods.length < 3) {
    return (
      <div className="mx-auto max-w-md py-10 text-center">
        <p className="text-5xl" aria-hidden="true">
          🌱
        </p>
        <h1 className="mt-3 text-2xl font-extrabold text-maxi-900">Your trends will grow here</h1>
        <p className="mt-2 text-ink/60">
          After a few check-ins you’ll see your patterns across days and weeks.
        </p>
        <button className="btn-primary mt-5" onClick={() => setShowCheckin(true)}>
          Check in now
        </button>
        {showCheckin && <MoodCheckinDialog onClose={() => setShowCheckin(false)} />}
      </div>
    )
  }

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-maxi-900">Mood trends</h1>
          <p className="text-sm text-ink/60">
            {inRange.length} check-ins in the last {range} days
          </p>
        </div>
        <div className="flex items-center gap-2">
          <div role="group" aria-label="Range" className="flex rounded-full bg-maxi-100 p-1">
            {RANGES.map((r) => (
              <button
                key={r}
                aria-pressed={range === r}
                onClick={() => setRange(r)}
                className={`rounded-full px-4 py-1.5 text-sm font-bold transition ${range === r ? 'bg-white text-maxi-800 shadow-soft' : 'text-ink/60'}`}
              >
                {r}d
              </button>
            ))}
          </div>
          <button className="btn-primary" onClick={() => setShowCheckin(true)}>
            Check in now
          </button>
        </div>
      </header>

      {insight && (
        <div className="card !bg-gradient-to-r !from-calm-50 !to-maxi-50">
          <h2 className="font-extrabold text-calm-700">💡 Insight</h2>
          <p className="mt-1 text-sm text-ink/80">{insight}</p>
          <p className="mt-1 text-xs text-ink/50">
            An observation from your own check-ins — never a diagnosis.
          </p>
        </div>
      )}

      <div className="grid gap-5 lg:grid-cols-2">
        <section className="card lg:col-span-2">
          <h2 className="mb-2 font-extrabold text-maxi-800">Daily average</h2>
          <LineChart points={daily} label="Daily mood average" />
        </section>
        <section className="card">
          <h2 className="mb-2 font-extrabold text-maxi-800">How often each face</h2>
          <BarChart bars={faceCounts} label="Count per mood face" />
        </section>
        <section className="card">
          <h2 className="mb-2 font-extrabold text-maxi-800">By weekday</h2>
          <BarChart bars={weekday} label="Average mood by weekday" color="#815fec" />
        </section>
      </div>

      <section className="card">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="font-extrabold text-maxi-800">Recent check-ins</h2>
          <button className="btn-ghost text-crisis-700" onClick={() => setConfirmAll(true)}>
            Delete all…
          </button>
        </div>
        <ul className="divide-y divide-maxi-100">
          {[...inRange]
            .reverse()
            .slice(0, 10)
            .map((m) => (
              <li key={m.id} className="flex items-center gap-3 py-2.5 text-sm">
                <span className="text-xl" aria-label={`Score ${m.score} of 5`}>
                  {FACE_EMOJI[m.score]}
                </span>
                <div className="flex-1">
                  <p className="text-xs text-ink/50">
                    {new Date(m.at).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}
                  </p>
                  {m.note && <p>{m.note}</p>}
                  {m.tags.length > 0 && (
                    <p className="mt-0.5 flex gap-1">
                      {m.tags.map((t) => (
                        <span key={t} className="chip bg-maxi-100 text-maxi-800">
                          {t}
                        </span>
                      ))}
                    </p>
                  )}
                </div>
                <button
                  className="btn-ghost !min-h-0 !px-3 !py-1 text-xs text-crisis-700"
                  onClick={() => void remove(m.id)}
                >
                  Delete
                </button>
              </li>
            ))}
        </ul>
      </section>

      <p className="text-sm">
        <Link to="/home" className="link">
          ← Back to Maxi
        </Link>
      </p>

      {showCheckin && <MoodCheckinDialog onClose={() => setShowCheckin(false)} />}
      {confirmAll && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-ink/40 p-6"
          role="dialog"
          aria-modal="true"
          aria-label="Delete all check-ins"
        >
          <div className="w-full max-w-sm rounded-3xl bg-white p-6 shadow-lift">
            <h2 className="font-extrabold text-maxi-900">Delete all check-ins?</h2>
            <p className="mt-1 text-sm text-ink/60">
              This removes your whole mood history. It cannot be undone.
            </p>
            <div className="mt-4 flex gap-2">
              <button className="btn-ghost flex-1" onClick={() => setConfirmAll(false)}>
                Cancel
              </button>
              <button
                className="btn-danger flex-1"
                onClick={async () => {
                  try {
                    await moodApi.deleteAll()
                    set('moods', [])
                    setConfirmAll(false)
                  } catch {
                    setConfirmAll(false)
                  }
                }}
              >
                Delete all
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
