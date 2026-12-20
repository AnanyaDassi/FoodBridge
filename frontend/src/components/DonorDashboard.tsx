import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import {
  donationStatusLabel,
  categoryLabel,
  listMyDonations,
  unitLabel,
  type Donation,
} from '../lib/donations.ts'
import { formatDate } from '../lib/format.ts'
import AddDonationDialog from './AddDonationDialog.tsx'
import RequestsDialog from './RequestsDialog.tsx'

/** The donor's page: an "Add donation" button and the list of their active donations. */
export default function DonorDashboard() {
  const [donations, setDonations] = useState<Donation[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [adding, setAdding] = useState(false)
  const [reviewing, setReviewing] = useState<Donation | null>(null)
  const [message, setMessage] = useState('')
  const [reloadKey, setReloadKey] = useState(0)

  useEffect(() => {
    let cancelled = false
    listMyDonations()
      .then((data) => {
        if (cancelled) return
        setDonations(data.donations)
        setLoadError('')
      })
      .catch(() => {
        if (!cancelled) setLoadError('Could not load your donations. Please try again.')
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [reloadKey])

  return (
    <>
      <div className="page-head">
        <h2>Active donations</h2>
        <button type="button" className="button primary" onClick={() => setAdding(true)}>
          + Add donation
        </button>
      </div>

      {message && (
        <p className="notice" role="status">
          {message}
        </p>
      )}

      {loading ? null : loadError ? (
        <p className="error" role="alert">
          {loadError}
        </p>
      ) : donations.length === 0 ? (
        <div className="empty">
          <p>You have no active donations.</p>
          <p className="hint">Use “Add donation” to list food that needs a home.</p>
        </div>
      ) : (
        <ul className="donation-list">
          {donations.map((d) => (
            <li key={d.id} className="donation-card">
              <div className="donation-top">
                <h3>{d.title}</h3>
                <span className="status" data-status={d.status}>
                  {donationStatusLabel(d.status, !!d.volunteer)}
                </span>
              </div>
              <p className="donation-meta">
                {d.quantity} {unitLabel(d.unit)} · {categoryLabel(d.category)}
              </p>
              <p>
                <strong>Expires</strong> {formatDate(d.expiresAt)}
              </p>
              <p>
                <strong>Pickup</strong> {d.pickupAddress}
              </p>
              {d.notes && <p className="hint">{d.notes}</p>}
              {d.approvedNgo && (
                <p>
                  <strong>Going to</strong> {d.approvedNgo.name} · {d.approvedNgo.phone}
                </p>
              )}
              {d.volunteer && (
                <p>
                  <strong>Volunteer</strong> {d.volunteer.name} · {d.volunteer.phone}
                </p>
              )}
              {d.approvedNgo && (
                <div className="card-actions">
                  <Link className="button small" to={`/track/${d.id}`}>
                    Track
                  </Link>
                </div>
              )}
              {d.status === 'requested' && !!d.pendingRequests && (
                <div className="card-actions">
                  <button
                    type="button"
                    className="button small approve"
                    onClick={() => setReviewing(d)}
                  >
                    Review {d.pendingRequests} {d.pendingRequests === 1 ? 'request' : 'requests'}
                  </button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}

      {reviewing && (
        <RequestsDialog
          donationId={reviewing.id}
          donationTitle={reviewing.title}
          onClose={() => setReviewing(null)}
          onRejected={() => setReloadKey((k) => k + 1)}
          onApproved={(text) => {
            setReviewing(null)
            setMessage(text)
            setReloadKey((k) => k + 1)
          }}
        />
      )}

      {adding && (
        <AddDonationDialog
          onClose={() => setAdding(false)}
          onCreated={() => {
            setAdding(false)
            setReloadKey((k) => k + 1)
          }}
        />
      )}
    </>
  )
}
