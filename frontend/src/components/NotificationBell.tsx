import { useCallback, useEffect, useId, useRef, useState } from 'react'
import { useNavigate } from 'react-router'
import { timeAgo } from '../lib/format.ts'
import {
  getNotifications,
  readAllNotifications,
  readNotification,
  type Notifications,
} from '../lib/notifications.ts'

/** How often the bell checks for news while the page is open. */
const POLL_MS = 30_000

/**
 * The bell in the top bar. Shows how many notifications are waiting; clicking one opens its
 * page and removes it, and "Mark all as read" removes them all.
 */
export default function NotificationBell() {
  const [data, setData] = useState<Notifications>({ unread: 0, notifications: [] })
  const [open, setOpen] = useState(false)
  const rootRef = useRef<HTMLDivElement>(null)
  const panelId = useId()
  const navigate = useNavigate()

  const refresh = useCallback(async () => {
    try {
      setData(await getNotifications())
    } catch {
      // Keep showing what we had; the next check will try again.
    }
  }, [])

  // Check now, then every 30 seconds, and whenever the person comes back to this tab.
  useEffect(() => {
    const check = () => {
      getNotifications()
        .then(setData)
        .catch(() => {
          // Keep showing what we had; the next check will try again.
        })
    }
    check()
    const timer = window.setInterval(check, POLL_MS)
    function onVisible() {
      if (document.visibilityState === 'visible') check()
    }
    document.addEventListener('visibilitychange', onVisible)
    window.addEventListener('focus', onVisible)
    return () => {
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', onVisible)
      window.removeEventListener('focus', onVisible)
    }
  }, [])

  // Close on Esc, or on a click anywhere outside the bell.
  useEffect(() => {
    if (!open) return
    function onKey(event: KeyboardEvent) {
      if (event.key === 'Escape') setOpen(false)
    }
    function onClick(event: MouseEvent) {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) setOpen(false)
    }
    document.addEventListener('keydown', onKey)
    document.addEventListener('mousedown', onClick)
    return () => {
      document.removeEventListener('keydown', onKey)
      document.removeEventListener('mousedown', onClick)
    }
  }, [open])

  async function openOne(id: string, link: string) {
    // Remove it from the list straight away; if that failed, the check below puts it back.
    setData((d) => ({
      unread: Math.max(0, d.unread - 1),
      notifications: d.notifications.filter((n) => n.id !== id),
    }))
    setOpen(false)
    navigate(link)
    try {
      await readNotification(id)
    } catch {
      void refresh()
    }
  }

  async function readAll() {
    setData({ unread: 0, notifications: [] })
    try {
      await readAllNotifications()
    } catch {
      void refresh()
    }
  }

  const label =
    data.unread > 0 ? `Notifications, ${data.unread} unread` : 'Notifications, none unread'

  return (
    <div className="bell" ref={rootRef}>
      <button
        type="button"
        className="icon-button"
        aria-label={label}
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => {
          setOpen((o) => !o)
          void refresh()
        }}
      >
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M6 9a6 6 0 1 1 12 0c0 6 2.5 7.5 2.5 7.5h-17S6 15 6 9Z" />
          <path d="M10 20a2 2 0 0 0 4 0" />
        </svg>
        {data.unread > 0 && (
          <span className="bell-badge" aria-hidden="true">
            {data.unread > 99 ? '99+' : data.unread}
          </span>
        )}
      </button>

      {open && (
        <div id={panelId} className="bell-panel" role="region" aria-label="Notifications">
          <div className="bell-head">
            <strong>Notifications</strong>
            {data.notifications.length > 0 && (
              <button type="button" className="text-button" onClick={() => void readAll()}>
                Mark all as read
              </button>
            )}
          </div>
          {data.notifications.length === 0 ? (
            <p className="bell-empty">You're all caught up.</p>
          ) : (
            <ul className="bell-list">
              {data.notifications.map((n) => (
                <li key={n.id}>
                  <button type="button" onClick={() => void openOne(n.id, n.link)}>
                    <span className="bell-message">{n.message}</span>
                    <span className="bell-time">{timeAgo(n.createdAt)}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          {data.unread > data.notifications.length && (
            <p className="bell-more">
              And {data.unread - data.notifications.length} older. They appear as you read these.
            </p>
          )}
        </div>
      )}
    </div>
  )
}
