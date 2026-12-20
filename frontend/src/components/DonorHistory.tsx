import { STATUS_LABELS, categoryLabel, unitLabel } from '../lib/donations.ts'
import { formatDate } from '../lib/format.ts'
import { HISTORY_PAGE_SIZE, listPastDonations } from '../lib/history.ts'
import { usePaged } from '../lib/usePaged.ts'
import Pager from './Pager.tsx'

/** My donations that are over. */
export default function DonorHistory() {
  const { items, total, loading, error, page, setPage } = usePaged(listPastDonations)

  return (
    <section className="history-section" aria-labelledby="history-donor">
      <h2 id="history-donor">My donations</h2>
      {loading ? null : error ? (
        <p className="error" role="alert">
          {error}
        </p>
      ) : items.length === 0 ? (
        <div className="empty">
          <p>No finished donations yet. Delivered, cancelled and expired ones show up here.</p>
        </div>
      ) : (
        <>
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th scope="col">Donation</th>
                  <th scope="col">Finished</th>
                  <th scope="col">Went to</th>
                  <th scope="col">Outcome</th>
                </tr>
              </thead>
              <tbody>
                {items.map((d) => (
                  <tr key={d.id}>
                    <td>
                      <strong>{d.title}</strong>
                      <span className="cell-sub">
                        {d.quantity} {unitLabel(d.unit)} · {categoryLabel(d.category)}
                      </span>
                    </td>
                    <td className="nowrap">{formatDate(d.finishedAt)}</td>
                    <td>
                      {d.approvedNgo?.name ?? '—'}
                      {d.volunteer && (
                        <span className="cell-sub">Delivered by {d.volunteer.name}</span>
                      )}
                    </td>
                    <td>
                      <span className="status" data-status={d.status}>
                        {STATUS_LABELS[d.status] ?? d.status}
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
