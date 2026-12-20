import { useEffect, useState } from 'react'
import { ApiError } from '../lib/api.ts'
import { categoryLabel, unitLabel } from '../lib/donations.ts'
import { formatDate } from '../lib/format.ts'
import {
  AVAILABLE_PAGE_SIZE,
  DEFAULT_FILTERS,
  countFilters,
  listAvailableDonations,
  requestDonation,
  type AvailableDonation,
  type AvailableFilters,
} from '../lib/requests.ts'
import FilterMenu from './FilterMenu.tsx'
import Pager from './Pager.tsx'

/** The filters in words, for the line above the list: "within 50 km, Dairy". */
function describeFilters(filters: AvailableFilters) {
  const parts: string[] = []
  if (filters.maxKm) parts.push(`within ${filters.maxKm} km`)
  if (filters.category) parts.push(categoryLabel(filters.category))
  if (filters.maxHours) parts.push(`expiring within ${filters.maxHours} hours`)
  return parts.length ? `${parts.join(', ')}, ` : ''
}

/** Food an NGO can ask for: nearest first, then soonest to expire, a page at a time. */
export default function AvailableDonations({ onRequested }: { onRequested: () => void }) {
  const [donations, setDonations] = useState<AvailableDonation[]>([])
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(1)
  const [filters, setFilters] = useState<AvailableFilters>(DEFAULT_FILTERS)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [busyId, setBusyId] = useState<string | null>(null)
  const [message, setMessage] = useState('')
  const [reloadKey, setReloadKey] = useState(0)

  useEffect(() => {
    let cancelled = false
    listAvailableDonations(filters, page)
      .then((data) => {
        if (cancelled) return
        // If the last item of a page was taken, step back to the previous page.
        if (data.donations.length === 0 && page > 1) {
          setPage(page - 1)
          return
        }
        setDonations(data.donations)
        setTotal(data.total)
        setLoadError('')
        setLoading(false)
      })
      .catch(() => {
        if (cancelled) return
        setLoadError('Could not load the available donations. Please try again.')
        setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [filters, page, reloadKey])

  async function handleRequest(donation: AvailableDonation) {
    setBusyId(donation.id)
    setMessage('')
    try {
      await requestDonation(donation.id)
      onRequested()
    } catch (err) {
      setMessage(err instanceof ApiError ? err.message : 'Something went wrong. Please try again.')
    } finally {
      setBusyId(null)
      // Show the new state, or drop a donation that was taken in the meantime.
      setReloadKey((k) => k + 1)
    }
  }

  function changeFilters(next: AvailableFilters) {
    setFilters(next)
    setPage(1) // a new filter means a new list, so start at its first page
  }

  const first = (page - 1) * AVAILABLE_PAGE_SIZE + 1
  const last = Math.min(page * AVAILABLE_PAGE_SIZE, total)

  return (
    <section aria-labelledby="available-title" className="ngo-section">
      <div className="page-head">
        <h2 id="available-title">Available donations</h2>
        <FilterMenu filters={filters} onChange={changeFilters} />
      </div>

      {message && (
        <p className="error" role="alert">
          {message}
        </p>
      )}

      {loading ? null : loadError ? (
        <p className="error" role="alert">
          {loadError}
        </p>
      ) : total === 0 ? (
        <div className="empty">
          <p>
            {countFilters(filters) > 0
              ? 'No donations match these filters.'
              : 'No donations are available right now.'}
          </p>
          <p className="hint">
            {countFilters(filters) > 0
              ? 'Open Filters to look further away or at other food.'
              : 'New food shows up here as donors list it.'}
          </p>
        </div>
      ) : (
        <>
          <p className="hint list-count" role="status">
            Showing {first}–{last} of {total}, {describeFilters(filters)}nearest first.
          </p>
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th scope="col">Donation</th>
                  <th scope="col">Distance</th>
                  <th scope="col">Expires</th>
                  <th scope="col">Pickup</th>
                  <th scope="col">
                    <span className="sr-only">Action</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {donations.map((d) => (
                  <tr key={d.id}>
                    <td>
                      <strong>{d.title}</strong>
                      <span className="cell-sub">
                        {d.quantity} {unitLabel(d.unit)} · {categoryLabel(d.category)}
                      </span>
                      {d.notes && <span className="cell-sub">{d.notes}</span>}
                    </td>
                    <td className="nowrap">{d.distanceKm} km</td>
                    <td className="nowrap">{formatDate(d.expiresAt)}</td>
                    <td>{d.pickupAddress}</td>
                    <td>
                      <div className="row-actions">
                        {d.myRequest ? (
                          <span className="status" data-status={`request-${d.myRequest}`}>
                            {d.myRequest === 'pending' ? 'Requested' : d.myRequest}
                          </span>
                        ) : (
                          <button
                            type="button"
                            className="button small approve"
                            disabled={busyId === d.id}
                            onClick={() => handleRequest(d)}
                          >
                            {busyId === d.id ? 'Requesting…' : 'Request'}
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pager page={page} total={total} pageSize={AVAILABLE_PAGE_SIZE} onPage={setPage} />
        </>
      )}
    </section>
  )
}
