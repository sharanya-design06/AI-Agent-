import { useId, type InputHTMLAttributes, type ReactNode } from 'react'

interface FieldProps extends InputHTMLAttributes<HTMLInputElement> {
  label: string
  error?: string
  hint?: string
}

export function Field({ label, error, hint, ...rest }: FieldProps) {
  const id = useId()
  const describedBy =
    [error ? `${id}-err` : null, hint ? `${id}-hint` : null].filter(Boolean).join(' ') || undefined
  return (
    <div>
      <label htmlFor={id} className="label">
        {label}
      </label>
      <input
        id={id}
        aria-invalid={!!error}
        aria-describedby={describedBy}
        className={`field ${error ? '!border-crisis-500' : ''}`}
        {...rest}
      />
      {hint && (
        <p id={`${id}-hint`} className="mt-1 text-xs text-ink/60">
          {hint}
        </p>
      )}
      {error && (
        <p id={`${id}-err`} className="mt-1 text-xs font-bold text-crisis-700">
          {error}
        </p>
      )}
    </div>
  )
}

export function Checkbox({
  label,
  ...rest
}: { label: ReactNode } & InputHTMLAttributes<HTMLInputElement>) {
  const id = useId()
  return (
    <label htmlFor={id} className="flex cursor-pointer items-start gap-3 text-sm">
      <input id={id} type="checkbox" className="mt-0.5 size-5 shrink-0 accent-maxi-600" {...rest} />
      <span>{label}</span>
    </label>
  )
}

export function Toggle({
  label,
  description,
  checked,
  onChange,
  required = false,
}: {
  label: string
  description?: string
  checked: boolean
  onChange?: (v: boolean) => void
  required?: boolean
}) {
  const id = useId()
  return (
    <div className="flex items-start justify-between gap-4 py-3">
      <div>
        <label htmlFor={id} className="font-bold">
          {label}
          {required && <span className="chip ml-2 bg-maxi-100 text-maxi-800">required</span>}
        </label>
        {description && <p className="mt-0.5 text-sm text-ink/60">{description}</p>}
      </div>
      <button
        id={id}
        role="switch"
        aria-checked={checked}
        aria-label={label}
        disabled={required}
        onClick={() => onChange?.(!checked)}
        className={`relative h-7 w-12 shrink-0 rounded-full transition focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-maxi-500 ${checked ? 'bg-calm-500' : 'bg-ink/20'} ${required ? 'opacity-60' : ''}`}
      >
        <span
          className={`absolute top-1 size-5 rounded-full bg-white shadow transition-all ${checked ? 'left-6' : 'left-1'}`}
        />
      </button>
    </div>
  )
}
