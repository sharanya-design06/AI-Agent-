import { Link, NavLink, useNavigate } from 'react-router-dom'
import { useState } from 'react'
import { useApp } from '../store'
import type { Role } from '../types'

const NAV: Record<Role, { to: string; label: string }[]> = {
  guest: [
    { to: '/', label: 'Home' },
    { to: '/about', label: 'About & safety' },
    { to: '/help', label: 'Get help' },
  ],
  user: [
    { to: '/home', label: 'Companion' },
    { to: '/mood', label: 'Mood' },
    { to: '/journal', label: 'Journal' },
    { to: '/assistant/reminders', label: 'Reminders' },
    { to: '/assistant/todos', label: 'To-dos' },
    { to: '/assistant/routines', label: 'Routines' },
    { to: '/privacy-centre', label: 'Privacy centre' },
    { to: '/settings', label: 'Settings' },
  ],
  counsellor: [
    { to: '/counsellor', label: 'Clients' },
    { to: '/counsellor/settings', label: 'Settings' },
  ],
  admin: [
    { to: '/admin', label: 'Dashboard' },
    { to: '/admin/accounts', label: 'Accounts' },
    { to: '/admin/counsellors', label: 'Counsellors' },
    { to: '/admin/content', label: 'Content' },
    { to: '/admin/audit', label: 'Audit' },
    { to: '/admin/health', label: 'Health' },
  ],
}

function Logo() {
  return (
    <span className="flex items-center gap-2 text-xl font-extrabold text-maxi-800">
      <svg viewBox="0 0 200 200" className="size-8" aria-hidden="true">
        <path d="M100 22c38 0 66 26 66 64 0 42-26 72-66 72s-66-30-66-72c0-38 28-64 66-64z" fill="#6f45dd" />
        <circle cx="80" cy="92" r="8" fill="#fff" />
        <circle cx="120" cy="92" r="8" fill="#fff" />
        <path d="M86 116 q14 12 28 0" stroke="#fff" strokeWidth="7" fill="none" strokeLinecap="round" />
      </svg>
      Maxi
    </span>
  )
}

export default function Header() {
  const { role, muted, set, logout } = useApp()
  const [open, setOpen] = useState(false)
  const nav = useNavigate()
  const links = NAV[role]

  return (
    <header className="sticky top-0 z-40 border-b border-maxi-100 bg-cream/90 backdrop-blur">
      <div className="mx-auto flex max-w-6xl items-center gap-2 px-4 py-3">
        <Link to={role === 'guest' ? '/' : links[0].to} className="shrink-0 rounded-full focus-visible:outline-3 focus-visible:outline-maxi-500">
          <Logo />
        </Link>

        <nav aria-label="Main" className="ml-4 hidden flex-1 items-center gap-1 overflow-x-auto lg:flex">
          {links.map(l => (
            <NavLink
              key={l.to}
              to={l.to}
              end={l.to === '/' || l.to === '/admin' || l.to === '/counsellor'}
              className={({ isActive }) => `nav-link whitespace-nowrap ${isActive ? 'nav-link-active' : ''}`}
            >
              {l.label}
            </NavLink>
          ))}
        </nav>

        <div className="ml-auto flex items-center gap-2">
          <button
            onClick={() => set('muted', !muted)}
            aria-pressed={muted}
            aria-label={muted ? 'Unmute Maxi sounds' : 'Mute Maxi sounds'}
            title={muted ? 'Unmute' : 'Mute'}
            className="btn-ghost size-11 !min-h-0 !p-0 text-lg"
          >
            {muted ? '🔇' : '🔊'}
          </button>
          <button onClick={() => set('helpOpen', true)} className="btn-help">
            Help Now
          </button>
          {role !== 'guest' ? (
            <button onClick={() => { logout(); nav('/') }} className="btn-ghost hidden sm:inline-flex">
              Log out
            </button>
          ) : (
            <Link to="/login" className="btn-ghost hidden sm:inline-flex">Log in</Link>
          )}
          <button
            className="btn-ghost size-11 !min-h-0 !p-0 text-xl lg:hidden"
            aria-expanded={open}
            aria-label="Menu"
            onClick={() => setOpen(o => !o)}
          >
            ☰
          </button>
        </div>
      </div>

      {open && (
        <nav aria-label="Mobile" className="border-t border-maxi-100 bg-white px-4 py-3 lg:hidden">
          <div className="flex flex-col gap-1">
            {links.map(l => (
              <NavLink
                key={l.to}
                to={l.to}
                end={l.to === '/' || l.to === '/admin' || l.to === '/counsellor'}
                onClick={() => setOpen(false)}
                className={({ isActive }) => `nav-link ${isActive ? 'nav-link-active' : ''}`}
              >
                {l.label}
              </NavLink>
            ))}
            {role !== 'guest' ? (
              <button onClick={() => { setOpen(false); logout(); nav('/') }} className="nav-link text-left">Log out</button>
            ) : (
              <NavLink to="/login" onClick={() => setOpen(false)} className="nav-link">Log in</NavLink>
            )}
          </div>
        </nav>
      )}
    </header>
  )
}
