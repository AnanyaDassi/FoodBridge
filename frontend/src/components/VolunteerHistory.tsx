import { categoryLabel, unitLabel } from '../lib/donations.ts'
import { formatDate } from '../lib/format.ts'
import { HISTORY_PAGE_SIZE, listPastPickups } from '../lib/history.ts'
import { usePaged } from '../lib/usePaged.ts'
import Pager from './Pager.tsx'

/** Pickups I delivered or declined. */
export default function VolunteerHistory() {
  const { items, total, loading, error, page, setPage } = usePaged(listPastPickups)

  return (
    <section className="history-section" aria-labelledby="history-volunteer">
      <h2 id="history-volunteer">My pickups</h2>
      {loading ? null : error ? (
        <p className="error" role="alert">
          {error}
        </p>
      ) : items.length === 0 ? (
        <div className="empty">
          <p>No finished pickups yet. Delivered and declined ones show up here.</p>
        </div>
      ) : (
        <>
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th scope="col">Donation</th>
                  <th scope="col">From → to</th>
                  <th scope="col">Finished</th>
                  <th scope="col">Outcome</th>
                </tr>
              </thead>
              <tbody>
                {items.map((p) => (
                  <tr key={p.id}>
                    <td>
                      <strong>{p.donation.title}</strong>
                      <span className="cell-sub">
                        {p.donation.quantity} {unitLabel(p.donation.unit)} ·{' '}
                        {categoryLabel(p.donation.category)}
                      </span>
                    </td>
                    <td>
                      {p.donor.name}
                      <span className="cell-sub">
                        {p.donation.pickupAddress}
                        {p.ngo && ` → ${p.ngo.name}`}
                      </span>
                    </td>
                    <td className="nowrap">{formatDate(p.finishedAt)}</td>
                    <td>
                      <span
                        className="status"
                        data-status={p.status === 'delivered' ? 'delivered' : 'request-declined'}
                      >
                        {p.status === 'delivered' ? 'Delivered' : 'Declined'}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pager page={page} total={total} pageSize={HISTORY_PAGE_SIZE} onPage={setPage} />
        </>
      )}
    </section>
  )
}
