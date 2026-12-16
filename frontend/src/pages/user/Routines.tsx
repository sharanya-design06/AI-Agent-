import { useState } from 'react'
import { useApp } from '../../store'
import { uid } from '../../mock'
import type { Routine, RoutineStep } from '../../types'
import { Field, Toggle } from '../../components/Field'

const DAY_NAMES = ['S', 'M', 'T', 'W', 'T', 'F', 'S']
const DAY_FULL = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']

function StepEditor({
  step,
  onChange,
  onRemove,
}: {
  step: RoutineStep
  onChange: (s: RoutineStep) => void
  onRemove: () => void
}) {
  return (
    <div className="space-y-2 rounded-2xl bg-maxi-50 p-3">
      <div className="flex gap-2">
        <input
          type="time"
          className="field !w-32"
          value={step.time}
          aria-label="Step time"
          onChange={(e) => onChange({ ...step, time: e.target.value })}
        />
        <input
          className="field flex-1"
          maxLength={100}
          value={step.text}
          aria-label="Step text"
          placeholder="What happens at this time?"
          onChange={(e) => onChange({ ...step, text: e.target.value })}
        />
        <button
          className="btn-ghost !min-h-0 shrink-0 !px-3 text-crisis-700"
          onClick={onRemove}
          aria-label="Remove step"
        >
          ✕
        </button>
      </div>
      <div className="flex gap-1" role="group" aria-label="Days of week">
        {DAY_NAMES.map((d, i) => (
          <button
            key={i}
            aria-pressed={step.days.includes(i)}
            aria-label={DAY_FULL[i]}
            onClick={() =>
              onChange({
                ...step,
                days: step.days.includes(i) ? step.days.filter((x) => x !== i) : [...step.days, i],
              })
            }
            className={`size-8 rounded-full text-xs font-bold transition ${step.days.includes(i) ? 'bg-maxi-600 text-white' : 'bg-white text-ink/50 hover:bg-maxi-100'}`}
          >
            {d}
          </button>
        ))}
      </div>
    </div>
  )
}

export default function Routines() {
  const { routines, set } = useApp()
  const [editingId, setEditingId] = useState<string | null>(null)
  const [draft, setDraft] = useState<Routine | null>(null)

  const startNew = () => {
    const r: Routine = {
      id: uid(),
      name: '',
      active: false,
      steps: [{ id: uid(), time: '08:00', text: '', days: [1, 2, 3, 4, 5] }],
    }
    setDraft(r)
    setEditingId(r.id)
  }
  const startEdit = (r: Routine) => {
    setDraft(structuredClone(r))
    setEditingId(r.id)
  }

  const saveDraft = () => {
    if (
      !draft ||
      !draft.name.trim() ||
      draft.steps.some((s) => !s.text.trim() || s.days.length === 0)
    )
      return
    const exists = routines.some((r) => r.id === draft.id)
    set(
      'routines',
      exists ? routines.map((r) => (r.id === draft.id ? draft : r)) : [...routines, draft],
    )
    setDraft(null)
    setEditingId(null)
  }

  const toggleActive = (r: Routine) =>
    set(
      'routines',
      routines.map((x) => (x.id === r.id ? { ...x, active: !x.active } : x)),
    )
  const remove = (id: string) =>
    set(
      'routines',
      routines.filter((r) => r.id !== id),
    )

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-maxi-900">Routines 🔁</h1>
          <p className="text-sm text-ink/60">
            Active routines prompt you gently at each step’s time.
          </p>
        </div>
        <button className="btn-primary" onClick={startNew} disabled={routines.length >= 10}>
          Add routine
        </button>
      </header>

      {routines.length === 0 && !draft && (
        <div className="card py-10 text-center text-ink/60">
          No routines yet. Try a “Morning reset” or an “Exam-week wind-down”.
        </div>
      )}

      <ul className="space-y-4">
        {routines.map((r) =>
          editingId === r.id && draft ? null : (
            <li key={r.id} className="card">
              <div className="flex flex-wrap items-center gap-3">
                <h2 className="flex-1 text-lg font-extrabold text-maxi-800">{r.name}</h2>
                <Toggle
                  label={r.active ? 'Active' : 'Inactive'}
                  checked={r.active}
                  onChange={() => toggleActive(r)}
                />
              </div>
              <ol className="mt-3 space-y-1.5">
                {r.steps.map((s) => (
                  <li key={s.id} className="flex items-center gap-3 text-sm">
                    <span className="w-14 shrink-0 font-mono font-bold text-maxi-700">
                      {s.time}
                    </span>
                    <span className="flex-1">{s.text}</span>
                    <span className="text-xs text-ink/40">
                      {s.days.length === 7 ? 'daily' : s.days.map((d) => DAY_NAMES[d]).join(' ')}
                    </span>
                  </li>
                ))}
              </ol>
              <div className="mt-3 flex gap-2">
                <button
                  className="btn-ghost !min-h-0 !px-3 !py-1 text-xs"
                  onClick={() => startEdit(r)}
                >
                  Edit
                </button>
                <button
                  className="btn-ghost !min-h-0 !px-3 !py-1 text-xs text-crisis-700"
                  onClick={() => remove(r.id)}
                >
                  Delete
                </button>
              </div>
            </li>
          ),
        )}
      </ul>

      {draft && (
        <section className="card space-y-4 ring-4 ring-maxi-200" aria-label="Edit routine">
          <Field
            label="Routine name"
            maxLength={60}
            value={draft.name}
            onChange={(e) => setDraft((d) => d && { ...d, name: e.target.value })}
            placeholder="e.g. Morning reset"
          />
          <div className="space-y-3">
            {draft.steps.map((s, i) => (
              <StepEditor
                key={s.id}
                step={s}
                onChange={(ns) =>
                  setDraft((d) => d && { ...d, steps: d.steps.map((x, j) => (j === i ? ns : x)) })
                }
                onRemove={() =>
                  setDraft((d) => d && { ...d, steps: d.steps.filter((_, j) => j !== i) })
                }
              />
            ))}
          </div>
          <button
            className="btn-secondary w-full"
            disabled={draft.steps.length >= 20}
            onClick={() =>
              setDraft(
                (d) =>
                  d && {
                    ...d,
                    steps: [
                      ...d.steps,
                      { id: uid(), time: '12:00', text: '', days: [1, 2, 3, 4, 5] },
                    ],
                  },
              )
            }
          >
            + Add step
          </button>
          <div className="flex justify-end gap-2">
            <button
              className="btn-ghost"
              onClick={() => {
                setDraft(null)
                setEditingId(null)
              }}
            >
              Cancel
            </button>
            <button className="btn-primary" onClick={saveDraft}>
              Save routine
            </button>
          </div>
        </section>
      )}
    </div>
  )
}
