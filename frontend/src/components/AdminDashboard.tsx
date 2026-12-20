import { Fragment, useEffect, useState } from 'react'
import { PAGE_SIZE, listPendingApplications, type Application } from '../lib/applications.ts'
import DecisionDialog from './DecisionDialog.tsx'

const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' })

/** The admin's page: NGO applications waiting for a decision, ten to a page. */
export default function AdminDashboard() {
  const [applications, setApplications] = useState<Application[]>([])
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(1)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [openId, setOpenId] = useState<string | null>(null)
  const [deciding, setDeciding] = useState<{
    application: Application
    decision: 'approve' | 'reject'
  } | null>(null)
  const [message, setMessage] = useState('')
  const [reloadKey, setReloadKey] = useState(0)

  useEffect(() => {
    let cancelled = false
    listPendingApplications('ngo', page)
      .then((data) => {
        if (cancelled) return
        // After deciding the last item of a page, step back to the previous page.
        if (data.applications.length === 0 && page > 1) {
          setPage(page - 1)
          return
        }
        setApplications(data.applications)
        setTotal(data.total)
        setLoadError('')
        setLoading(false)
      })
      .catch(() => {
        if (cancelled) return
        setLoadError('Could not load the applications. Please try again.')
        setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [page, reloadKey])

  const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE))
  const first = (page - 1) * PAGE_SIZE + 1
  const last = Math.min(page * PAGE_SIZE, total)

  return (
    <>
      <div className="page-head">
        <h2>
          Pending NGO applications
          {!loading && !loadError && <span className="count-badge">{total}</span>}
        </h2>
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
      ) : applications.length === 0 ? (
        <div className="empty">
          <p>No NGO applications are waiting.</p>
        </div>
      ) : (
        <>
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th scope="col">NGO</th>
                  <th scope="col">Applicant</th>
                  <th scope="col">Applied</th>
                  <th scope="col">
                    <span className="sr-only">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {applications.map((a) => {
                  const open = openId === a.id
                  return (
                    <Fragment key={a.id}>
                      <tr>
                        <td>
                          <button
                            type="button"
                            className="row-toggle"
                            aria-expanded={open}
                            onClick={() => setOpenId(open ? null : a.id)}
                          >
                            <span className="row-caret" aria-hidden="true">
                              {open ? '▾' : '▸'}
                            </span>
                            {a.details.name ?? 'Unnamed NGO'}
                          </button>
                        </td>
                        <td>
                          {a.applicant.name}
                          <span className="cell-sub">{a.applicant.email}</span>
                        </td>
                        <td className="nowrap">{dateFormat.format(new Date(a.createdAt))}</td>
                        <td>
                          <div className="row-actions">
                            <button
                              type="button"
                              className="button small approve"
                              onClick={() => setDeciding({ application: a, decision: 'approve' })}
                            >
                              Approve
                            </button>
                            <button
                              type="button"
                              className="button small reject"
                              onClick={() => setDeciding({ application: a, decision: 'reject' })}
                            >
                              Reject
                            </button>
                          </div>
                        </td>
                      </tr>
                      {open && (
                        <tr className="detail-row">
                          <td colSpan={4}>
                            <dl className="details">
                              <dt>Address</dt>
                              <dd>{a.details.address ?? '—'}</dd>
                              <dt>Phone</dt>
                              <dd>{a.details.phone ?? '—'}</dd>
                              <dt>Registration</dt>
                              <dd>{a.details.registrationNumber ?? '—'}</dd>
                            </dl>
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  )
                })}
              </tbody>
            </table>
          </div>

          <nav className="pager" aria-label="Pages">
            <span>
              {first}–{last} of {total}
            </span>
            <span className="pager-buttons">
              <button
                type="button"
                className="button small"
                disabled={page <= 1}
                onClick={() => setPage(page - 1)}
              >
                Previous
              </button>
              <span>
                Page {page} of {pageCount}
              </span>
              <button
                type="button"
                className="button small"
                disabled={page >= pageCount}
                onClick={() => setPage(page + 1)}
              >
                Next
              </button>
            </span>
          </nav>
        </>
      )}

      {deciding && (
        <DecisionDialog
          application={deciding.application}
          decision={deciding.decision}
          onClose={() => setDeciding(null)}
          onDone={(text) => {
            setDeciding(null)
            setMessage(text)
            setOpenId(null)
            setReloadKey((k) => k + 1)
          }}
        />
      )}
    </>
  )
}
