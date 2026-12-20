import { useEffect, useRef, useState } from 'react'
import { ApiError } from '../lib/api.ts'
import {
  REQUESTS_PAGE_SIZE,
  approveRequest,
  listRequestsForDonation,
  rejectRequest,
  type DonationRequest,
} from '../lib/requests.ts'
import Pager from './Pager.tsx'

type Choice = { id: string; action: 'approve' | 'reject' }

/**
 * The NGOs asking for one donation, nearest first, a few at a time.
 * The donor approves one (the others are declined) or rejects them one by one.
 */
export default function RequestsDialog({
  donationId,
  donationTitle,
  onClose,
  onApproved,
  onRejected,
}: {
  donationId: string
  donationTitle: string
  onClose: () => void
  onApproved: (message: string) => void
  onRejected: () => void
}) {
  const dialogRef = useRef<HTMLDialogElement>(null)
  const [requests, setRequests] = useState<DonationRequest[]>([])
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(1)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [choice, setChoice] = useState<Choice | null>(null)
  const [busy, setBusy] = useState(false)
  const [formError, setFormError] = useState('')
  const [reloadKey, setReloadKey] = useState(0)

  useEffect(() => {
    const dialog = dialogRef.current
    if (dialog && !dialog.open) dialog.showModal()
  }, [])

  useEffect(() => {
    let cancelled = false
    listRequestsForDonation(donationId, page)
      .then((data) => {
        if (cancelled) return
        // After rejecting the last one on a page, step back to the previous page.
        if (data.requests.length === 0 && page > 1) {
          setPage(page - 1)
          return
        }
        setRequests(data.requests)
        setTotal(data.total)
        setLoadError('')
        setLoading(false)
      })
      .catch(() => {
        if (cancelled) return
        setLoadError('Could not load the requests. Please try again.')
        setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [donationId, page, reloadKey])

  async function handleConfirm(request: DonationRequest, action: Choice['action']) {
    setBusy(true)
    setFormError('')
    try {
      if (action === 'approve') {
        const result = await approveRequest(request.id)
        onApproved(
          `${donationTitle} will go to ${request.ngo.name}. ` +
            (result.volunteerAssigned
              ? 'A volunteer has been assigned to pick it up.'
              : 'A volunteer will be assigned as soon as one is available.'),
        )
        return
      }
      await rejectRequest(request.id)
      setChoice(null)
      setReloadKey((k) => k + 1)
      onRejected()
    } catch (err) {
      setFormError(
        err instanceof ApiError ? err.message : 'Something went wrong. Please try again.',
      )
      setChoice(null)
      // The list may be out of date (for example it was already answered), so refresh it.
      setReloadKey((k) => k + 1)
    } finally {
      setBusy(false)
    }
  }

  return (
    <dialog ref={dialogRef} className="modal" onClose={onClose} aria-labelledby="requests-dialog">
      <div className="modal-head">
        <h2 id="requests-dialog">Requests for {donationTitle}</h2>
        <button type="button" className="modal-close" onClick={onClose} aria-label="Close">
          ×
        </button>
      </div>

      <div className="modal-body">
        {loading ? null : loadError ? (
          <p className="error" role="alert">
            {loadError}
          </p>
        ) : total === 0 ? (
          <p>No requests are waiting. New ones will show up here.</p>
        ) : (
          <>
            <p className="hint">
              {total} waiting, nearest to your pickup first. Approving one declines the rest.
            </p>
            <ul className="request-list">
              {requests.map((r) => (
                <li key={r.id} className="request-row">
                  <div className="request-info">
                    <strong>{r.ngo.name}</strong>
                    <span>{r.distanceKm} km from pickup</span>
                    <span>{r.ngo.address}</span>
                    <span>{r.ngo.phone}</span>
                  </div>
                  {choice?.id === r.id ? (
                    <div className="request-actions">
                      <span className="request-ask">
                        {choice.action === 'approve' ? 'Approve this NGO?' : 'Reject this NGO?'}
                      </span>
                      <div className="row-actions">
                        <button
                          type="button"
                          className={`button small ${choice.action === 'approve' ? 'approve' : 'reject'}`}
                          disabled={busy}
                          onClick={() => handleConfirm(r, choice.action)}
                        >
                          {busy ? 'Saving…' : 'Confirm'}
                        </button>
                        <button
                          type="button"
                          className="button small"
                          disabled={busy}
                          onClick={() => setChoice(null)}
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="request-actions">
                      <div className="row-actions">
                        <button
                          type="button"
                          className="button small approve"
                          disabled={busy}
                          onClick={() => setChoice({ id: r.id, action: 'approve' })}
                        >
                          Approve
                        </button>
                        <button
                          type="button"
                          className="button small reject"
                          disabled={busy}
                          onClick={() => setChoice({ id: r.id, action: 'reject' })}
                        >
                          Reject
                        </button>
                      </div>
                    </div>
                  )}
                </li>
              ))}
            </ul>
            {total > REQUESTS_PAGE_SIZE && (
              <Pager
                page={page}
                total={total}
                pageSize={REQUESTS_PAGE_SIZE}
                onPage={(next) => {
                  setChoice(null)
                  setPage(next)
                }}
              />
            )}
          </>
        )}
        {formError && (
          <p className="error" role="alert">
            {formError}
          </p>
        )}
      </div>
    </dialog>
  )
}
