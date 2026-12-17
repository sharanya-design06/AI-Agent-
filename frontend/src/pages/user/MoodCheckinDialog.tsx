import { useState } from 'react'
import { Link } from 'react-router-dom'
import Modal from '../../components/Modal'
import MoodFaces from '../../components/MoodFaces'
import { MOOD_TAGS } from '../../mock'
import { useApp } from '../../store'
import { moodApi, toMood } from '../../api/features'
import type { MoodCheckin } from '../../types'

export default function MoodCheckinDialog({
  onClose,
  onSaved,
}: {
  onClose: () => void
  onSaved?: (m: MoodCheckin) => void
}) {
  const { moods, set } = useApp()
  const [score, setScore] = useState<1 | 2 | 3 | 4 | 5 | null>(null)
  const [note, setNote] = useState('')
  const [tags, setTags] = useState<string[]>([])
  const [error, setError] = useState('')
  const [saved, setSaved] = useState<MoodCheckin | null>(null)

  const today = new Date().toDateString()
  const todayCount = moods.filter((m) => new Date(m.at).toDateString() === today).length

  const toggleTag = (t: string) =>
    setTags((ts) => (ts.includes(t) ? ts.filter((x) => x !== t) : ts.length < 3 ? [...ts, t] : ts))

  const save = async () => {
    if (!score) {
      setError('Pick a face first.')
      return
    }
    if (todayCount >= 5) {
      setError('You have already checked in 5 times today. See you tomorrow 💜')
      return
    }
    try {
      const response = await moodApi.create(score, tags, note.trim() || undefined)
      const m = toMood(response)
      set('moods', [...moods, m])
      setSaved(m)
      onSaved?.(m)
    } catch {
      setError('Could not save your check-in. Please try again.')
    }
  }

  if (saved) {
    return (
      <Modal title="Saved 💜" onClose={onClose}>
        <p aria-live="polite" className="text-sm text-ink/70">
          Thanks for checking in. Every check-in helps you see your own patterns.
        </p>
        {saved.score <= 2 && (
          <div className="mt-4 rounded-2xl bg-calm-50 p-4">
            <p className="text-sm font-bold text-calm-700">
              Sounds like a heavy moment. Want to try something gentle?
            </p>
            <div className="mt-3 flex gap-2">
              <Link to="/coping/breathing" className="btn-calm flex-1">
                Breathe
              </Link>
              <Link to="/coping/grounding" className="btn-secondary flex-1">
                Ground
              </Link>
            </div>
          </div>
        )}
        <button className="btn-primary mt-4 w-full" onClick={onClose}>
          Done
        </button>
      </Modal>
    )
  }

  return (
    <Modal title="How are you feeling?" onClose={onClose}>
      <div className="space-y-5">
        <MoodFaces
          value={score}
          onChange={(s) => {
            setScore(s)
            setError('')
          }}
        />
        <div>
          <label htmlFor="mood-note" className="label">
            Add a note (optional)
          </label>
          <textarea
            id="mood-note"
            className="field min-h-20 resize-y"
            maxLength={280}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="What’s on your mind?"
          />
          <p className="mt-1 text-right text-xs text-ink/40">{note.length}/280</p>
        </div>
        <fieldset>
          <legend className="label">Tags (up to 3)</legend>
          <div className="flex flex-wrap gap-2">
            {MOOD_TAGS.map((t) => (
              <button
                key={t}
                aria-pressed={tags.includes(t)}
                onClick={() => toggleTag(t)}
                className={`chip border-2 transition ${tags.includes(t) ? 'border-maxi-600 bg-maxi-600 text-white' : 'border-maxi-200 bg-white text-ink/70 hover:border-maxi-400'}`}
              >
                {t}
              </button>
            ))}
          </div>
        </fieldset>
        {error && (
          <p
            aria-live="polite"
            className="rounded-2xl bg-crisis-50 px-4 py-2 text-sm font-bold text-crisis-700"
          >
            {error}
          </p>
        )}
        <div className="flex gap-3">
          <button className="btn-ghost flex-1" onClick={onClose}>
            Cancel
          </button>
          <button className="btn-primary flex-1" onClick={() => void save()}>
            Save
          </button>
        </div>
      </div>
    </Modal>
  )
}
