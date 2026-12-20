import type { ReactNode } from 'react'
import { NavLink } from 'react-router'
import { useAuth } from '../lib/authContext.ts'

// Simple line icons, drawn inside a 24x24 box.
const ICONS = {
  about: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 11v5M12 8h.01" />
    </>
  ),
  donor: (
    <>
      <rect x="3" y="8" width="18" height="4" rx="1" />
      <path d="M12 8v13M5 12v9h14v-9M7.5 8a2.5 2.5 0 1 1 0-5C10 3 12 8 12 8s2-5 4.5-5a2.5 2.5 0 1 1 0 5" />
    </>
  ),
  ngo: (
    <>
      <path d="M4 21V5a1 1 0 0 1 1-1h8a1 1 0 0 1 1 1v16M14 10h5a1 1 0 0 1 1 1v10M3 21h18" />
      <path d="M8 8h2M8 12h2M8 16h2" />
    </>
  ),
  volunteer: (
    <>
      <path d="M3 6h11v10H3zM14 9h4l3 3v4h-7" />
      <circle cx="7" cy="18" r="2" />
      <circle cx="17" cy="18" r="2" />
    </>
  ),
  admin: (
    <>
      <path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z" />
      <path d="m9 12 2 2 4-4" />
    </>
  ),
}

const PAGES = [
  { label: 'Donor', path: '/donor', icon: ICONS.donor },
  { label: 'NGO', path: '/ngo', icon: ICONS.ngo },
  { label: 'Volunteer', path: '/volunteer', icon: ICONS.volunteer },
  { label: 'Admin', path: '/admin', icon: ICONS.admin, role: 'admin' as const },
]

function NavIcon({ children }: { children: ReactNode }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {children}
    </svg>
  )
}

/** Left-hand column for logged-in users: logo, an About page, then one item per role page. */
export default function Sidebar() {
  const { user } = useAuth()
  // Admin is never self-assigned, so only people who were given it see it.
  const pages = PAGES.filter((page) => !page.role || user?.roles.includes(page.role))

  return (
    <aside className="sidebar">
      <NavLink to="/" className="sidebar-brand">
        <span className="brand-mark" aria-hidden="true" />
        FoodBridge
      </NavLink>
      <nav aria-label="Sections">
        <NavLink to="/" end>
          <NavIcon>{ICONS.about}</NavIcon>
          About
        </NavLink>

        <p className="sidebar-label sidebar-label-gap">Dashboards</p>
        {pages.map((page) => (
          <NavLink key={page.path} to={page.path}>
            <NavIcon>{page.icon}</NavIcon>
            {page.label}
          </NavLink>
        ))}
      </nav>
    </aside>
  )
}
