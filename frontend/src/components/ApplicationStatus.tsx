import type { ReactNode } from 'react'

/** Shown while an admin has not decided yet. */
export function PendingCard({ children }: { children: ReactNode }) {
  return (
    <div className="status-card" role="status">
      <h3>Waiting for admin approval</h3>
      <p>{children}</p>
    </div>
  )
}

/** Shown above the form after a rejection, so the person can fix things and apply again. */
export function RejectedCard({ reason }: { reason: string | null }) {
  return (
    <div className="status-card rejected" role="status">
      <h3>Your last application was rejected</h3>
      <p>
        <strong>Reason:</strong> {reason}
      </p>
      <p className="hint">You can fix this and apply again below.</p>
    </div>
  )
}
