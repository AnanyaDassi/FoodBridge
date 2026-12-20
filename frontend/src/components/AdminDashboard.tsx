import { Fragment, useEffect, useState } from 'react'
import {
  PAGE_SIZE,
  VEHICLES,
  listPendingApplications,
  type Application,
} from '../lib/applications.ts'
import { formatDate } from '../lib/format.ts'
import DecisionDialog from './DecisionDialog.tsx'
import Pager from './Pager.tsx'

type AppRole = 'ngo' | 'volunteer'

const TABS: { role: AppRole; label: string; empty: string }[] = [
  { role: 'ngo', label: 'NGOs', empty: 'No NGO applications are waiting.' },
  { role: 'volunteer', label: 'Volunteers', empty: 'No volunteer applications are waiting.' },
]

/** The admin's page: NGO and volunteer applications waiting for a decision, ten to a page. */
export default function AdminDashboard() {
  const [role, setRole] = useState<AppRole>('ngo')
  const [counts, setCounts] = useState<Partial<Record<AppRole, number>>>({})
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
    listPendingApplications(role, page)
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
  }, [role, page, reloadKey])

  // How many are waiting in each tab, so the admin sees work in the other tab too.
  useEffect(() => {
    let cancelled = false
    Promise.all(TABS.map((tab) => listPendingApplications(tab.role, 1)))
      .then((results) => {
        if (cancelled) return
        setCounts({ ngo: results[0]!.total, volunteer: results[1]!.total })
      })
      .catch(() => {
        // The tabs just show no number; the list itself reports its own errors.
      })
    return () => {
      cancelled = true
    }
  }, [reloadKey])

  function chooseTab(next: AppRole) {
    if (next === role) return
    setRole(next)
    setPage(1)
    setApplications([])
    setTotal(0)
    setOpenId(null)
    setMessage('')
    setLoadError('')
    setLoading(true)
  }

  return (
    <>
      <div className="page-head">
        <h2>Pending applications</h2>
      </div>

      <div className="tabs" role="tablist" aria-label="Application type">
        {TABS.map((tab) => (
          <button
            key={tab.role}
            type="button"
            role="tab"
            aria-selected={tab.role === role}
            className="tab"
            onClick={() => chooseTab(tab.role)}
          >
            {tab.label}
            {counts[tab.role] !== undefined && (
              <span className="count-badge">{counts[tab.role]}</span>
            )}
          </button>
        ))}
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
          <p>{TABS.find((tab) => tab.role === role)!.empty}</p>
        </div>
      ) : (
        <>
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th scope="col">{role === 'ngo' ? 'NGO' : 'Volunteer'}</th>
                  <th scope="col">{role === 'ngo' ? 'Applicant' : 'Area'}</th>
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
                            {role === 'ngo' ? (a.details.name ?? 'Unnamed NGO') : a.applicant.name}
                          </button>
                          {a.isChange && <span className="tag">Change request</span>}
                        </td>
                        <td>
                          {role === 'ngo' ? a.applicant.name : (a.details.area ?? '—')}
                          <span className="cell-sub">{a.applicant.email}</span>
                        </td>
                        <td className="nowrap">{formatDate(a.createdAt)}</td>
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
                            {a.isChange ? (
                              <ChangeDetails application={a} />
                            ) : role === 'ngo' ? (
                              <dl className="details">
                                <dt>Address</dt>
                                <dd>{a.details.address ?? '—'}</dd>
                                <dt>Phone</dt>
                                <dd>{a.details.phone ?? '—'}</dd>
                                <dt>Registration</dt>
                                <dd>{a.details.registrationNumber ?? '—'}</dd>
                              </dl>
                            ) : (
                              <dl className="details">
                                <dt>Phone</dt>
                                <dd>{a.details.phone ?? '—'}</dd>
                                <dt>Area</dt>
                                <dd>{a.details.area ?? '—'}</dd>
                                <dt>Travels by</dt>
                                <dd>
                                  {VEHICLES.find((v) => v.value === a.details.vehicle)?.label ??
                                    '—'}
                                </dd>
                                <dt>ID number</dt>
                                <dd>{a.details.idNumber ?? '—'}</dd>
                              </dl>
                            )}
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  )
                })}
              </tbody>
            </table>
          </div>

          <Pager page={page} total={total} pageSize={PAGE_SIZE} onPage={setPage} />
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

/** For a change request: each field that is asked to change, as it is now and as it would be. */
function ChangeDetails({ application }: { application: Application }) {
  const fields =
    application.role === 'ngo'
      ? ([
          ['Name', 'name'],
          ['Address', 'address'],
          ['Latitude', 'lat'],
          ['Longitude', 'lng'],
          ['Phone', 'phone'],
        ] as const)
      : ([['Phone', 'phone']] as const)

  return (
    <dl className="details">
      {fields.map(([label, key]) => {
        const now = application.current?.[key] ?? '—'
        const asked = application.details[key] ?? '—'
        return (
          <Fragment key={key}>
            <dt>{label}</dt>
            <dd>
              {now === asked ? (
                now
              ) : (
                <>
                  <span className="was">{now}</span> → <strong>{asked}</strong>
                </>
              )}
            </dd>
          </Fragment>
        )
      })}
    </dl>
  )
}
