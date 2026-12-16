import { useState } from 'react'
import { exercises } from '../../mock'
import Modal from '../../components/Modal'
import { Field } from '../../components/Field'

export default function Content() {
  const [rows, setRows] = useState(exercises)
  const [editing, setEditing] = useState<(typeof exercises)[number] | null>(null)
  const [preview, setPreview] = useState<string | null>(null)
  const [notice, setNotice] = useState('')

  const save = () => {
    if (!editing) return
    setRows((rs) =>
      rs.map((r) => (r.id === editing.id ? { ...editing, version: editing.version + 1 } : r)),
    )
    setNotice(`"${editing.title}" published immediately as version ${editing.version + 1}.`)
    setEditing(null)
  }

  const deactivate = (id: string) => {
    setRows((rs) => rs.map((r) => (r.id === id ? { ...r, active: !r.active } : r)))
    setNotice('Exercises referenced by sessions can only be deactivated, never hard-deleted.')
  }

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-maxi-900">Content library</h1>
          <p className="text-sm text-ink/60">
            Breathing patterns and grounding scripts. Changes go live immediately.
          </p>
        </div>
        <button
          className="btn-primary"
          onClick={() =>
            setEditing({
              id: `ex-new-${rows.length}`,
              title: '',
              kind: 'breathing',
              order: rows.length + 1,
              active: true,
              version: 0,
            })
          }
        >
          Create exercise
        </button>
      </header>

      {notice && (
        <p
          aria-live="polite"
          className="rounded-2xl bg-maxi-100 px-4 py-2 text-sm font-bold text-maxi-800"
        >
          {notice}
        </p>
      )}

      <div className="card overflow-x-auto !p-0">
        <table className="w-full min-w-[560px] text-left text-sm">
          <caption className="sr-only">Exercises</caption>
          <thead>
            <tr className="border-b border-maxi-100 text-xs uppercase tracking-wide text-ink/40">
              <th scope="col" className="px-5 py-3">
                Order
              </th>
              <th scope="col" className="px-5 py-3">
                Title
              </th>
              <th scope="col" className="px-5 py-3">
                Kind
              </th>
              <th scope="col" className="px-5 py-3">
                Version
              </th>
              <th scope="col" className="px-5 py-3">
                Active
              </th>
              <th scope="col" className="px-5 py-3">
                Actions
              </th>
            </tr>
          </thead>
          <tbody>
            {[...rows]
              .sort((a, b) => a.order - b.order)
              .map((r) => (
                <tr
                  key={r.id}
                  className={`border-b border-maxi-50 last:border-0 ${r.active ? '' : 'opacity-50'}`}
                >
                  <td className="px-5 py-3">{r.order}</td>
                  <td className="px-5 py-3 font-bold">{r.title}</td>
                  <td className="px-5 py-3">{r.kind}</td>
                  <td className="px-5 py-3">v{r.version}</td>
                  <td className="px-5 py-3">{r.active ? '✅' : '—'}</td>
                  <td className="px-5 py-3">
                    <div className="flex gap-1">
                      <button
                        className="btn-ghost !min-h-0 !px-3 !py-1 text-xs"
                        onClick={() => setEditing(r)}
                      >
                        Edit
                      </button>
                      <button
                        className="btn-ghost !min-h-0 !px-3 !py-1 text-xs"
                        onClick={() => setPreview(r.title)}
                      >
                        Preview
                      </button>
                      <button
                        className="btn-ghost !min-h-0 !px-3 !py-1 text-xs text-crisis-700"
                        onClick={() => deactivate(r.id)}
                      >
                        {r.active ? 'Deactivate' : 'Activate'}
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
          </tbody>
        </table>
      </div>

      {editing && (
        <Modal
          title={editing.version === 0 ? 'Create exercise' : `Edit "${editing.title}"`}
          onClose={() => setEditing(null)}
          wide
        >
          <div className="space-y-4">
            <Field
              label="Title"
              value={editing.title}
              onChange={(e) => setEditing((x) => x && { ...x, title: e.target.value })}
            />
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="ex-kind" className="label">
                  Kind
                </label>
                <select
                  id="ex-kind"
                  className="field"
                  value={editing.kind}
                  onChange={(e) => setEditing((x) => x && { ...x, kind: e.target.value })}
                >
                  <option value="breathing">breathing</option>
                  <option value="grounding">grounding</option>
                </select>
              </div>
              <Field
                label="Display order"
                type="number"
                min={1}
                value={editing.order}
                onChange={(e) => setEditing((x) => x && { ...x, order: +e.target.value })}
              />
            </div>
            <div>
              <label htmlFor="ex-instructions" className="label">
                Instructions (max 2000 chars, no HTML)
              </label>
              <textarea
                id="ex-instructions"
                className="field min-h-28"
                maxLength={2000}
                placeholder="Breathe in for 4 seconds, hold for 4…"
              />
            </div>
            <div className="grid grid-cols-4 gap-2">
              {['In', 'Hold', 'Out', 'Hold'].map((p, i) => (
                <Field key={i} label={`${p} (s)`} type="number" min={1} defaultValue={4} />
              ))}
            </div>
            <button className="btn-primary w-full" onClick={save} disabled={!editing.title.trim()}>
              Publish (bumps version)
            </button>
          </div>
        </Modal>
      )}

      {preview && (
        <Modal title={`Preview: ${preview}`} onClose={() => setPreview(null)}>
          <div className="flex flex-col items-center gap-4 py-4">
            <div
              className="breath-animate flex size-36 items-center justify-center rounded-full bg-gradient-to-br from-calm-300 to-maxi-400 text-sm font-extrabold text-white"
              style={{ ['--breath-cycle' as string]: '12s' }}
            >
              Breathe in…
            </div>
            <p className="text-sm text-ink/60">Exactly what users see on the coping pages.</p>
          </div>
        </Modal>
      )}
    </div>
  )
}
