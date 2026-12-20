import { STATUS_LABELS, categoryLabel, unitLabel } from '../lib/donations.ts'
import { formatDate } from '../lib/format.ts'
import { HISTORY_PAGE_SIZE, listPastRequests } from '../lib/history.ts'
import { REQUEST_LABELS } from '../lib/requests.ts'
import { usePaged } from '../lib/usePaged.ts'
import Pager from './Pager.tsx'

/** My organization's requests that are over. */
export default function NgoHistory() {
  const { items, total, loading, error, page, setPage } = usePaged(listPastRequests)

  return (
    <section className="history-section" aria-labelledby="history-ngo">
      <h2 id="history-ngo">My organization's requests</h2>
      {loading ? null : error ? (
        <p className="error" role="alert">
          {error}
        </p>
      ) : items.length === 0 ? (
        <div className="empty">
          <p>No finished requests yet. Declined and delivered ones show up here.</p>
        </div>
      ) : (
        <>
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th scope="col">Donation</th>
                  <th scope="col">Answered</th>
                  <th scope="col">Delivery</th>
                  <th scope="col">Outcome</th>
                </tr>
              </thead>
              <tbody>
                {items.map((r) => (
                  <tr key={r.id}>
                    <td>
                      <strong>{r.donation.title}</strong>
                      <span className="cell-sub">
                        {r.donation.quantity} {unitLabel(r.donation.unit)} ·{' '}
                        {categoryLabel(r.donation.category)}
                      </span>
                    </td>
                    <td className="nowrap">{r.decidedAt ? formatDate(r.decidedAt) : '—'}</td>
                    <td>
                      {r.volunteer ? `Delivered by ${r.volunteer.name}` : '—'}
                      {r.deliveredAt && (
                        <span className="cell-sub">{formatDate(r.deliveredAt)}</span>
                      )}
                    </td>
                    <td>
                      {r.status === 'approved' ? (
                        <span className="status" data-status={r.donation.status}>
                          {STATUS_LABELS[r.donation.status] ?? r.donation.status}
                        </span>
                      ) : (
                        <span className="status" data-status={`request-${r.status}`}>
                          {REQUEST_LABELS[r.status]}
                        </span>
                      )}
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
