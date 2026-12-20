import { useEffect, useState } from 'react'
import { Link, Navigate, useParams } from 'react-router'
import PlaceMap from '../components/PlaceMap.tsx'
import RouteMap from '../components/RouteMap.tsx'
import { ApiError } from '../lib/api.ts'
import { useAuth } from '../lib/authContext.ts'
import { categoryLabel, unitLabel } from '../lib/donations.ts'
import { formatDate } from '../lib/format.ts'
import { STAGE_TEXT, getTracking, type Tracking } from '../lib/tracking.ts'

const REFRESH_MS = 30_000

/** Where one donation is and who is bringing it. Opened by the donor or the NGO it is going to. */
export default function TrackPage() {
  const { id = '' } = useParams()
  const { user, loading } = useAuth()
  const [track, setTrack] = useState<Tracking | null>(null)
  const [error, setError] = useState('')

  // Load it, and look again every so often so the page follows the food.
  useEffect(() => {
    if (!user) return
    let cancelled = false
    const load = () =>
      getTracking(id)
        .then((data) => {
          if (cancelled) return
          setTrack(data)
          setError('')
        })
        .catch((err) => {
          if (cancelled) return
          setError(
            err instanceof ApiError && err.status === 404
              ? 'We could not find that donation, or it is not yours to follow.'
              : 'Could not load this page. Please try again.',
          )
        })
    load()
    const timer = setInterval(load, REFRESH_MS)
    return () => {
      cancelled = true
      clearInterval(timer)
    }
  }, [id, user])

  if (loading) return null
  if (!user) return <Navigate to="/login" replace />

  const back = track?.viewer === 'ngo' ? '/ngo' : '/donor'

  if (error && !track) {
    return (
      <section className="role-page">
        <p className="error" role="alert">
          {error}
        </p>
        <Link to="/donor">Back to my page</Link>
      </section>
    )
  }
  if (!track) return null

  const { donation, ngo, volunteer, stage, foodAt } = track
  const text = STAGE_TEXT[stage]
  const pickup = { lat: donation.pickupLat, lng: donation.pickupLng }

  return (
    <section className="role-page track-page">
      <p>
        <Link to={back}>← Back</Link>
      </p>
      <h1>{donation.title}</h1>
      <p className="donation-meta">
        {donation.quantity} {unitLabel(donation.unit)} · {categoryLabel(donation.category)}
      </p>

      <div className="track-stage" data-stage={stage}>
        <h2>{text.title}</h2>
        <p>{text.detail}</p>
      </div>

      {/* Where the food is now. */}
      {foodAt === 'road' && ngo && volunteer ? (
        <RouteMap
          from={pickup}
          to={ngo}
          fromLabel="Pickup"
          toLabel={ngo.name}
          vehicle={volunteer.vehicle}
        />
      ) : foodAt === 'ngo' && ngo ? (
        <PlaceMap at={ngo} label={`Delivered to ${ngo.name}`} />
      ) : (
        <PlaceMap at={pickup} label={`Food at ${donation.pickupAddress}`} />
      )}

      <dl className="details track-details">
        <dt>Pick up from</dt>
        <dd>
          {donation.pickupAddress}
          <span className="cell-sub">{track.donor.name}</span>
          <span className="cell-sub">Pick up by {formatDate(donation.expiresAt)}</span>
        </dd>
        <dt>Going to</dt>
        <dd>
          {ngo ? (
            <>
              {ngo.name}
              <span className="cell-sub">{ngo.address}</span>
              <span className="cell-sub">{ngo.phone}</span>
            </>
          ) : (
            '—'
          )}
        </dd>
        <dt>Volunteer</dt>
        <dd>
          {volunteer ? (
            <>
              {volunteer.name}
              <span className="cell-sub">{volunteer.phone}</span>
              <span className="cell-sub">
                Travelling by {volunteer.vehicle === 'walking' ? 'foot' : volunteer.vehicle}
              </span>
            </>
          ) : (
            <span className="hint">Shown once a volunteer accepts the pickup.</span>
          )}
        </dd>
      </dl>

      {volunteer && (
        <ol className="track-steps" aria-label="Progress">
          <li data-done={!!volunteer.acceptedAt}>
            Volunteer accepted
            {volunteer.acceptedAt && (
              <span className="cell-sub">{formatDate(volunteer.acceptedAt)}</span>
            )}
          </li>
          <li data-done={!!volunteer.pickedUpAt}>
            Picked up
            {volunteer.pickedUpAt && (
              <span className="cell-sub">{formatDate(volunteer.pickedUpAt)}</span>
            )}
          </li>
          <li data-done={!!volunteer.deliveredAt}>
            Delivered
            {volunteer.deliveredAt && (
              <span className="cell-sub">{formatDate(volunteer.deliveredAt)}</span>
            )}
          </li>
        </ol>
      )}
    </section>
  )
}
