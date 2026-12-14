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
        <defs>
          <radialGradient id="logoBody" cx="36%" cy="25%" r="85%">
            <stop offset="0%" stopColor="#ffffff" />
            <stop offset="80%" stopColor="#efecf8" />
            <stop offset="100%" stopColor="#d6d0e9" />
          </radialGradient>
        </defs>
        <line x1="100" y1="30" x2="100" y2="14" stroke="#c9c2e2" strokeWidth="10" strokeLinecap="round" />
        <circle cx="100" cy="12" r="11" fill="#2abfae" />
        <ellipse cx="100" cy="112" rx="78" ry="74" fill="url(#logoBody)" stroke="#c9c2e2" strokeWidth="5" />
        <ellipse cx="72" cy="104" rx="11" ry="15" fill="#3b3650" />
        <ellipse cx="128" cy="104" rx="11" ry="15" fill="#3b3650" />
        <circle cx="76" cy="98" r="4" fill="#fff" />
        <circle cx="132" cy="98" r="4" fill="#fff" />
        <ellipse cx="52" cy="128" rx="12" ry="8" fill="#f6b8cb" opacity=".8" />
        <ellipse cx="148" cy="128" rx="12" ry="8" fill="#f6b8cb" opacity=".8" />
        <path d="M78 134 q22 20 44 0" stroke="#4b4660" strokeWidth="9" fill="none" strokeLinecap="round" />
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
