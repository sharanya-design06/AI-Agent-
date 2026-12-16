import { Link, Outlet, useLocation } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import Header from './Header'
import HelpNowPanel from './HelpNowPanel'

export function Disclaimer({ className = '' }: { className?: string }) {
  const { t } = useTranslation()
  return (
    <p
      className={`rounded-2xl bg-maxi-100 px-4 py-2 text-center text-sm font-bold text-maxi-800 ${className}`}
    >
      {t('disclaimer')}
    </p>
  )
}

export default function Shell() {
  const denied = (useLocation().state as { denied?: boolean } | null)?.denied
  return (
    <div className="flex min-h-screen flex-col">
      <Header />
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:py-8">
        {denied && (
          <p
            role="alert"
            className="mb-4 rounded-2xl bg-crisis-50 px-4 py-2 text-center text-sm font-bold text-crisis-700"
          >
            You do not have access to that page.
          </p>
        )}
        <Outlet />
      </main>
      <footer className="border-t border-maxi-100 py-6 text-center text-xs text-ink/50">
        <p>
          Maxi is an AI companion, not a doctor or therapist. In a crisis call Tele-MANAS 14416 or
          112.
        </p>
        <p className="mt-1">
          <Link to="/privacy" className="link">
            Privacy
          </Link>{' '}
          ·{' '}
          <Link to="/terms" className="link">
            Terms
          </Link>{' '}
          ·{' '}
          <Link to="/about" className="link">
            Safety
          </Link>
        </p>
      </footer>
      <HelpNowPanel />
    </div>
  )
}
