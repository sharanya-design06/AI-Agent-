import type { ReactNode } from 'react'
import Companion from '../companion/Companion'
import type { CompanionAction } from '../types'

/** Centered card layout shared by the auth / token pages. */
export default function AuthCard({
  title,
  subtitle,
  children,
  action = 'idle',
}: {
  title: string
  subtitle?: string
  children: ReactNode
  action?: CompanionAction
}) {
  return (
    <div className="mx-auto max-w-md">
      <div className="mb-4 flex justify-center">
        <Companion action={action} size={110} showStatus={false} />
      </div>
      <div className="card">
        <h1 className="text-center text-2xl font-extrabold text-maxi-900">{title}</h1>
        {subtitle && <p className="mt-1 text-center text-sm text-ink/60">{subtitle}</p>}
        <div className="mt-5">{children}</div>
      </div>
    </div>
  )
}
