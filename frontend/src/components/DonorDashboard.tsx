import { useEffect, useState } from 'react'
import { CATEGORIES, STATUS_LABELS, UNITS, listMyDonations, type Donation } from '../lib/donations.ts'
import AddDonationDialog from './AddDonationDialog.tsx'

const categoryLabel = (value: string) => CATEGORIES.find((c) => c.value === value)?.label ?? value
const unitLabel = (value: string) => UNITS.find((u) => u.value === value)?.label.toLowerCase() ?? value

const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' })

/** The donor's page: an "Add donation" button and the list of their active donations. */
export default function DonorDashboard() {
  const [donations, setDonations] = useState<Donation[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [adding, setAdding] = useState(false)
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
                  {STATUS_LABELS[d.status] ?? d.status}
                </span>
              </div>
              <p className="donation-meta">
                {d.quantity} {unitLabel(d.unit)} · {categoryLabel(d.category)}
              </p>
              <p>
                <strong>Expires</strong> {dateFormat.format(new Date(d.expiresAt))}
              </p>
              <p>
                <strong>Pickup</strong> {d.pickupAddress}
              </p>
              {d.notes && <p className="hint">{d.notes}</p>}
            </li>
          ))}
        </ul>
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
