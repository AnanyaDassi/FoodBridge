import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router'
import { useAuth } from '../lib/authContext.ts'

/** The logged-in user's name in the header. Clicking it opens a small menu with "Log out". */
export default function UserMenu() {
  const { user, logout } = useAuth()
  const navigate = useNavigate()
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)

  // Close on a click elsewhere or on Escape.
  useEffect(() => {
    if (!open) return
    const onClick = (event: MouseEvent) => {
      if (!ref.current?.contains(event.target as Node)) setOpen(false)
    }
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false)
    }
    document.addEventListener('mousedown', onClick)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onClick)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  async function handleLogout() {
    await logout()
    setOpen(false)
    navigate('/login')
  }

  if (!user) return null

  // "Asha Verma" -> "AV"
  const initials = user.name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => word[0]?.toUpperCase())
    .join('')

  return (
    <div className="user-menu" ref={ref}>
      <button
        type="button"
        className="user-menu-button"
        aria-expanded={open}
        aria-haspopup="true"
        onClick={() => setOpen((o) => !o)}
      >
        <span className="avatar" aria-hidden="true">
          {initials}
        </span>
        <span className="user-menu-name">{user.name}</span>
        <span className="user-menu-caret" aria-hidden="true">
          ▾
        </span>
      </button>
      {open && (
        <div className="user-menu-panel">
          <p className="user-menu-email">{user.email}</p>
          <button
            type="button"
            onClick={() => {
              setOpen(false)
              navigate('/history')
            }}
          >
            History
          </button>
          <button
            type="button"
            onClick={() => {
              setOpen(false)
              navigate('/settings')
            }}
          >
            Settings
          </button>
          <button type="button" onClick={() => void handleLogout()}>
            Log out
          </button>
        </div>
      )}
    </div>
  )
}
