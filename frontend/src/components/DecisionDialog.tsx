import { useEffect, useRef, useState, type FormEvent } from 'react'
import { ApiError } from '../lib/api.ts'
import { approveApplication, rejectApplication, type Application } from '../lib/applications.ts'
import Field from './Field.tsx'

/** Pop-up that asks the admin to confirm an approval, or to give a reason for a rejection. */
export default function DecisionDialog({
  application,
  decision,
  onClose,
  onDone,
}: {
  application: Application
  decision: 'approve' | 'reject'
  onClose: () => void
  onDone: (message: string) => void
}) {
  const dialogRef = useRef<HTMLDialogElement>(null)
  const [reason, setReason] = useState('')
  const [reasonError, setReasonError] = useState('')
  const [formError, setFormError] = useState('')
  const [busy, setBusy] = useState(false)
  const isNgo = application.role === 'ngo'
  const name = isNgo ? (application.details.name ?? 'this NGO') : application.applicant.name
  const isChange = application.isChange
  const who = application.applicant.name

  useEffect(() => {
    const dialog = dialogRef.current
    if (dialog && !dialog.open) dialog.showModal()
  }, [])

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    setFormError('')
    if (decision === 'reject' && !reason.trim()) {
      setReasonError('Enter a reason. The applicant will see it.')
      return
    }

    setBusy(true)
    try {
      if (decision === 'approve') {
        await approveApplication(application.id)
        onDone(isChange ? `Approved the change for ${who}.` : `Approved ${name}.`)
      } else {
        await rejectApplication(application.id, reason.trim())
        onDone(isChange ? `Rejected the change for ${who}.` : `Rejected ${name}.`)
      }
    } catch (err) {
      setFormError(
        err instanceof ApiError ? err.message : 'Something went wrong. Please try again.',
      )
      setBusy(false)
    }
  }

  return (
    <dialog
      ref={dialogRef}
      className="modal narrow"
      onClose={onClose}
      aria-labelledby="decision-title"
    >
      <form onSubmit={handleSubmit} noValidate>
        <div className="modal-head">
          <h2 id="decision-title">
            {decision === 'approve'
              ? isChange
                ? 'Approve change'
                : 'Approve application'
              : isChange
                ? 'Reject change'
                : 'Reject application'}
          </h2>
          <button type="button" className="modal-close" onClick={onClose} aria-label="Close">
            ×
          </button>
        </div>

        <div className="modal-body">
          {decision === 'approve' && isChange ? (
            <p>
              Approve the change for <strong>{isNgo ? name : who}</strong>?{' '}
              {isNgo
                ? 'Their organization will be updated with the new name, address and phone.'
                : 'Their volunteer profile will be updated with the new phone number.'}
            </p>
          ) : decision === 'approve' ? (
            <p>
              {isNgo ? (
                <>
                  Approve <strong>{name}</strong>? {application.applicant.name} will get the NGO
                  role and {name} will be added as an organization. They will be able to request
                  donations.
                </>
              ) : (
                <>
                  Approve <strong>{name}</strong> as a volunteer? They will get the Volunteer role
                  and a volunteer profile with the details they sent. They will be able to pick up
                  donations.
                </>
              )}
            </p>
          ) : (
            <>
              <p>
                {isChange ? (
                  <>
                    Reject the change for <strong>{isNgo ? name : who}</strong>? Their current
                    details stay in use, and they can ask again.
                  </>
                ) : (
                  <>
                    Reject <strong>{name}</strong>? {isNgo ? application.applicant.name : 'They'}{' '}
                    can apply again later.
                  </>
                )}
              </p>
              <Field label="Reason (shown to the applicant)" error={reasonError}>
                {(props) => (
                  <textarea
                    {...props}
                    rows={3}
                    value={reason}
                    onChange={(e) => {
                      setReason(e.target.value)
                      setReasonError('')
                    }}
                  />
                )}
              </Field>
            </>
          )}
          {formError && (
            <p className="error" role="alert">
              {formError}
            </p>
          )}
        </div>

        <div className="modal-foot">
          <button type="button" className="button" onClick={onClose}>
            Cancel
          </button>
          <button
            type="submit"
            className={decision === 'approve' ? 'primary' : 'primary danger'}
            disabled={busy}
          >
            {busy ? 'Saving…' : decision === 'approve' ? 'Approve' : 'Reject'}
          </button>
        </div>
      </form>
    </dialog>
  )
}
