import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { categoryLabel, unitLabel } from '../lib/donations.ts'
import { formatDate } from '../lib/format.ts'
import { REQUEST_LABELS, listMyRequests, requestProgress, type MyRequest } from '../lib/requests.ts'

/** What the NGO has asked for, and what the donors answered. */
export default function MyRequests({ reloadKey }: { reloadKey: number }) {
  const [requests, setRequests] = useState<MyRequest[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')

  useEffect(() => {
    let cancelled = false
    listMyRequests()
      .then((data) => {
        if (cancelled) return
        setRequests(data.requests)
        setLoadError('')
      })
      .catch(() => {
        if (!cancelled) setLoadError('Could not load your requests. Please try again.')
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [reloadKey])

  return (
    <section aria-labelledby="requests-title" className="ngo-section">
      <div className="page-head">
        <h2 id="requests-title">My requests</h2>
      </div>

      {loading ? null : loadError ? (
        <p className="error" role="alert">
          {loadError}
        </p>
      ) : requests.length === 0 ? (
        <div className="empty">
          <p>No open requests.</p>
          <p className="hint">Declined and delivered requests are in your history.</p>
        </div>
      ) : (
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th scope="col">Donation</th>
                <th scope="col">Requested</th>
                <th scope="col">Pickup</th>
                <th scope="col">Status</th>
              </tr>
            </thead>
            <tbody>
              {requests.map((r) => {
                const progress = requestProgress(r.donation.status, !!r.volunteer)
                return (
                  <tr key={r.id}>
                    <td>
                      <strong>{r.donation.title}</strong>
                      <span className="cell-sub">
                        {r.donation.quantity} {unitLabel(r.donation.unit)} ·{' '}
                        {categoryLabel(r.donation.category)}
                      </span>
                    </td>
                    <td className="nowrap">
                      {formatDate(r.createdAt)}
                      {r.decidedAt && (
                        <span className="cell-sub">Answered {formatDate(r.decidedAt)}</span>
                      )}
                    </td>
                    {/* The address is shared only once the donor has said yes. */}
                    <td>
                      {r.status === 'approved' ? r.donation.pickupAddress : '—'}
                      {r.volunteer && (
                        <span className="cell-sub">
                          Volunteer: {r.volunteer.name} · {r.volunteer.phone}
                        </span>
                      )}
                    </td>
                    <td>
                      {r.status === 'approved' ? (
                        <>
                          <span className="status" data-status={r.donation.status}>
                            {progress.label}
                          </span>
                          {progress.detail && <span className="cell-sub">{progress.detail}</span>}
                        </>
                      ) : (
                        <span className="status" data-status={`request-${r.status}`}>
                          {REQUEST_LABELS[r.status]}
                        </span>
                      )}
                      {r.status === 'approved' && (
                        <Link className="cell-sub" to={`/track/${r.donation.id}`}>
                          Track
                        </Link>
                      )}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  )
}
