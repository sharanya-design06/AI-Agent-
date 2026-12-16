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
      <svg viewBox="0 0 200 240" className="size-8" aria-hidden="true">
        <defs>
          <radialGradient id="logoBody" cx="38%" cy="22%" r="88%">
            <stop offset="0%" stopColor="#ffffff" />
            <stop offset="75%" stopColor="#efecf2" />
            <stop offset="100%" stopColor="#d8d2dc" />
          </radialGradient>
        </defs>
        <path
          d="M100 62 c-30 0 -56 28 -61 76 -4.5 44 24 80 61 80 s65.5 -36 61 -80 c-5 -48 -31 -76 -61 -76 z"
          fill="url(#logoBody)"
          stroke="#c9c2d2"
          strokeWidth="4"
        />
        <ellipse
          cx="100"
          cy="46"
          rx="27"
          ry="21"
          fill="url(#logoBody)"
          stroke="#c9c2d2"
          strokeWidth="4"
        />
        <circle cx="91" cy="47" r="5" fill="#2e2a3d" />
        <circle cx="109" cy="47" r="5" fill="#2e2a3d" />
        <circle cx="100" cy="98" r="9" fill="#2abfae" />
      </svg>
      Maxi
    </span>
  )
}

export default function Header() {
  const { role, muted, set, signOut } = useApp()
  const [open, setOpen] = useState(false)
  const nav = useNavigate()
  const links = NAV[role]

  return (
    <header className="sticky top-0 z-40 border-b border-maxi-100 bg-cream/90 backdrop-blur">
      <div className="mx-auto flex max-w-6xl items-center gap-2 px-4 py-3">
        <Link
          to={role === 'guest' ? '/' : links[0].to}
          className="shrink-0 rounded-full focus-visible:outline-3 focus-visible:outline-maxi-500"
        >
          <Logo />
        </Link>

        <nav
          aria-label="Main"
          className="ml-4 hidden flex-1 items-center gap-1 overflow-x-auto lg:flex"
        >
          {links.map((l) => (
            <NavLink
              key={l.to}
              to={l.to}
              end={l.to === '/' || l.to === '/admin' || l.to === '/counsellor'}
              className={({ isActive }) =>
                `nav-link whitespace-nowrap ${isActive ? 'nav-link-active' : ''}`
              }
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
            <button
              onClick={() => {
                void signOut().then(() => nav('/'))
              }}
              className="btn-ghost hidden sm:inline-flex"
            >
              Log out
            </button>
          ) : (
            <Link to="/login" className="btn-ghost hidden sm:inline-flex">
              Log in
            </Link>
          )}
          <button
            className="btn-ghost size-11 !min-h-0 !p-0 text-xl lg:hidden"
            aria-expanded={open}
            aria-label="Menu"
            onClick={() => setOpen((o) => !o)}
          >
            ☰
          </button>
        </div>
      </div>

      {open && (
        <nav aria-label="Mobile" className="border-t border-maxi-100 bg-white px-4 py-3 lg:hidden">
          <div className="flex flex-col gap-1">
            {links.map((l) => (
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
              <button
                onClick={() => {
                  setOpen(false)
                  void signOut().then(() => nav('/'))
                }}
                className="nav-link text-left"
              >
                Log out
              </button>
            ) : (
              <NavLink to="/login" onClick={() => setOpen(false)} className="nav-link">
                Log in
              </NavLink>
            )}
          </div>
        </nav>
      )}
    </header>
  )
}
