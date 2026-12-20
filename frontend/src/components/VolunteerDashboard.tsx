import { useEffect, useState } from 'react'
import { ApiError } from '../lib/api.ts'
import { categoryLabel, unitLabel } from '../lib/donations.ts'
import { formatDate } from '../lib/format.ts'
import {
  PICKUP_LABELS,
  acceptPickup,
  declinePickup,
  getVolunteerHome,
  markDelivered,
  markPickedUp,
  setAvailability,
  type VolunteerHome,
} from '../lib/volunteer.ts'
import { useAuth } from '../lib/authContext.ts'
import PickupRoute from './PickupRoute.tsx'
import RouteMap from './RouteMap.tsx'
import Switch from './Switch.tsx'

/** The volunteer's page: the availability switch, and the pickup they have been given. */
export default function VolunteerDashboard() {
  const { user } = useAuth()
  const [home, setHome] = useState<VolunteerHome | null>(null)
  const [loadError, setLoadError] = useState('')
  const [busy, setBusy] = useState(false)
  const [asking, setAsking] = useState(false) // "Can't do this?" is waiting for a confirmation
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')

  useEffect(() => {
    let cancelled = false
    getVolunteerHome()
      .then((data) => {
        if (!cancelled) setHome(data)
      })
      .catch(() => {
        if (!cancelled) setLoadError('Could not load your page. Please try again.')
      })
    return () => {
      cancelled = true
    }
  }, [])

  /** Runs one action, then shows the page it returns. */
  async function run(action: () => Promise<VolunteerHome>, done?: string) {
    setBusy(true)
    setError('')
    setMessage('')
    try {
      setHome(await action())
      setAsking(false)
      if (done) setMessage(done)
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Something went wrong. Please try again.')
    } finally {
      setBusy(false)
    }
  }

  if (loadError) {
    return (
      <p className="error" role="alert">
        {loadError}
      </p>
    )
  }
  if (!home) return null

  const { profile, current } = home

  return (
    <>
      <h2 className="page-title">{user?.name}</h2>

      <section className="status-card availability" aria-labelledby="availability-title">
        <div className="availability-head">
          <h3 id="availability-title">Availability</h3>
          <Switch
            label="Available for pickups"
            checked={profile.available}
            disabled={busy}
            onChange={(next) =>
              run(
                () => setAvailability(next),
                next ? undefined : 'You will not be given new pickups.',
              )
            }
          />
        </div>
        <p>
          {profile.available
            ? "You're available. New pickups near you can be assigned to you."
            : "You're not available. No new pickups will be assigned to you."}
        </p>
        {!profile.available && current && (
          <p className="hint">You can still finish your current pickup.</p>
        )}
      </section>

      {message && (
        <p className="notice" role="status">
          {message}
        </p>
      )}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}

      <section className="ngo-section" aria-labelledby="pickup-title">
        <div className="page-head">
          <h2 id="pickup-title">Current pickup</h2>
        </div>

        {!current ? (
          <div className="empty">
            <p>No pickup right now.</p>
            <p className="hint">We'll show it here as soon as one is assigned to you.</p>
          </div>
        ) : (
          <div className="donation-card pickup-card">
            <div className="donation-top">
              <h3>{current.donation.title}</h3>
              <span className="status" data-status={current.status}>
                {PICKUP_LABELS[current.status]}
              </span>
            </div>
            <p className="donation-meta">
              {current.donation.quantity} {unitLabel(current.donation.unit)} ·{' '}
              {categoryLabel(current.donation.category)}
            </p>
            <p>
              <strong>Pick up by</strong> {formatDate(current.donation.expiresAt)}
            </p>
            {current.donation.notes && <p className="hint">{current.donation.notes}</p>}

            <dl className="details pickup-details">
              <dt>Pick up from</dt>
              <dd>
                {current.donation.pickupAddress}
                <span className="cell-sub">
                  {current.distanceKm} km from your home (straight line) · {current.donor.name}
                </span>
              </dd>
              <dt>Deliver to</dt>
              <dd>
                {current.ngo ? (
                  <>
                    {current.ngo.name}
                    <span className="cell-sub">{current.ngo.address}</span>
                    <span className="cell-sub">{current.ngo.phone}</span>
                  </>
                ) : (
                  '—'
                )}
              </dd>
            </dl>

            {/* Once accepted: the way from where you are to the pickup. */}
            {current.status === 'accepted' && current.route && (
              <PickupRoute home={profile} pickup={current.route.pickup} vehicle={profile.vehicle} />
            )}
            {/* Once collected: the way from the pickup to the NGO. */}
            {current.status === 'picked_up' && current.route?.ngo && (
              <RouteMap
                from={current.route.pickup}
                to={current.route.ngo}
                fromLabel="Pickup"
                toLabel={current.ngo?.name ?? 'NGO'}
                vehicle={profile.vehicle}
              />
            )}

            <div className="pickup-actions">
              {current.status === 'picked_up' ? (
                <button
                  type="button"
                  className="button small approve"
                  disabled={busy}
                  onClick={() =>
                    run(() => markDelivered(current.id), 'Delivered. Thank you for helping!')
                  }
                >
                  Mark delivered
                </button>
              ) : (
                <>
                  {current.status === 'assigned' ? (
                    <button
                      type="button"
                      className="button small approve"
                      disabled={busy}
                      onClick={() =>
                        run(() => acceptPickup(current.id), 'Accepted. The route is below.')
                      }
                    >
                      Accept pickup
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="button small approve"
                      disabled={busy}
                      onClick={() => run(() => markPickedUp(current.id))}
                    >
                      Mark picked up
                    </button>
                  )}
                  {asking ? (
                    <span className="pickup-ask">
                      <span className="request-ask">Give this pickup up?</span>
                      <button
                        type="button"
                        className="button small reject"
                        disabled={busy}
                        onClick={() =>
                          run(() => declinePickup(current.id), 'Thanks. We will find someone else.')
                        }
                      >
                        Confirm
                      </button>
                      <button
                        type="button"
                        className="button small"
                        disabled={busy}
                        onClick={() => setAsking(false)}
                      >
                        Cancel
                      </button>
                    </span>
                  ) : (
                    <button
                      type="button"
                      className="button small reject"
                      disabled={busy}
                      onClick={() => setAsking(true)}
                    >
                      Can't do this
                    </button>
                  )}
                </>
              )}
            </div>
          </div>
        )}
      </section>
    </>
  )
}
