import { FACES } from './faces'

export default function MoodFaces({
  value,
  onChange,
}: {
  value: number | null
  onChange: (score: 1 | 2 | 3 | 4 | 5) => void
}) {
  return (
    <div role="radiogroup" aria-label="How are you feeling?" className="flex justify-between gap-1">
      {FACES.map((f) => (
        <button
          key={f.score}
          role="radio"
          aria-checked={value === f.score}
          aria-label={`${f.label} (${f.score} of 5)`}
          onClick={() => onChange(f.score)}
          className={`flex size-14 flex-col items-center justify-center rounded-2xl text-2xl transition focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-maxi-500 sm:size-16 ${
            value === f.score
              ? 'bg-maxi-600 shadow-lift ring-4 ring-maxi-200'
              : 'bg-maxi-50 hover:bg-maxi-100'
          }`}
        >
          <span aria-hidden="true">{f.emoji}</span>
          <span
            className={`text-[10px] font-bold ${value === f.score ? 'text-white' : 'text-ink/60'}`}
          >
            {f.score}
          </span>
        </button>
      ))}
    </div>
  )
}
