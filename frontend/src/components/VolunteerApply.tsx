import { useEffect, useState, type FormEvent } from 'react'
import { ApiError } from '../lib/api.ts'
import {
  EMPTY_VOLUNTEER_FORM,
  applyAsVolunteer,
  getMyApplication,
  validateVolunteerForm,
  volunteerFormFrom,
  type MyApplication,
  type VolunteerForm,
} from '../lib/applications.ts'
import { formatDate } from '../lib/format.ts'
import { PendingCard, RejectedCard } from './ApplicationStatus.tsx'
import VolunteerFields from './VolunteerFields.tsx'

/** Shown on the Volunteer page to someone who is not a volunteer yet: apply, or see how it is going. */
export default function VolunteerApply() {
  const [application, setApplication] = useState<MyApplication | null>(null)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')

  useEffect(() => {
    let cancelled = false
    getMyApplication('volunteer')
      .then((data) => {
        if (!cancelled) setApplication(data.application)
      })
      .catch(() => {
        if (!cancelled) setLoadError('Could not load your application. Please try again.')
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [])

  return (
    <>
      <h2 className="page-title">Become a volunteer</h2>
      <p className="lead">
        Volunteers pick up surplus food from donors and bring it to NGOs. An admin reviews every
        application before the volunteer role is given.
      </p>

      {loading ? null : loadError ? (
        <p className="error" role="alert">
          {loadError}
        </p>
      ) : application?.status === 'pending' ? (
        <PendingCard>
          You applied on {formatDate(application.createdAt)}. You will get access to the volunteer
          page once an admin approves it.
        </PendingCard>
      ) : (
        <>
          {application?.status === 'rejected' && (
            <RejectedCard reason={application.rejectionReason} />
          )}
          <VolunteerApplyForm previous={application} onSent={setApplication} />
        </>
      )}
    </>
  )
}

function VolunteerApplyForm({
  previous,
  onSent,
}: {
  previous: MyApplication | null
  onSent: (application: MyApplication) => void
}) {
  // After a rejection, start from what they sent last time.
  const [values, setValues] = useState<VolunteerForm>(() =>
    previous ? volunteerFormFrom(previous.details) : EMPTY_VOLUNTEER_FORM,
  )
  const [errors, setErrors] = useState<Partial<Record<keyof VolunteerForm, string>>>({})
  const [formError, setFormError] = useState('')
  const [busy, setBusy] = useState(false)

  function set(key: keyof VolunteerForm, value: string) {
    setValues((current) => ({ ...current, [key]: value }))
    setErrors((current) => ({ ...current, [key]: undefined }))
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    setFormError('')
    const found = validateVolunteerForm(values)
    setErrors(found)
    if (Object.keys(found).length > 0) return

    setBusy(true)
    try {
      const data = await applyAsVolunteer(values)
      onSent(data.application)
    } catch (err) {
      if (err instanceof ApiError) {
        setErrors(err.fields)
        setFormError(Object.keys(err.fields).length > 0 ? '' : err.message)
      } else {
        setFormError('Something went wrong. Please try again.')
      }
      setBusy(false)
    }
  }

  return (
    <form className="apply-form" onSubmit={handleSubmit} noValidate>
      <VolunteerFields
        values={values}
        errors={errors}
        onChange={set}
        onLocation={(lat, lng) => {
          setValues((current) => ({ ...current, lat, lng }))
          setErrors((current) => ({ ...current, lat: undefined, lng: undefined }))
        }}
        idHint="Helps the admin verify you. Leave it empty if you prefer."
      />

      {formError && (
        <p className="error" role="alert">
          {formError}
        </p>
      )}
      <button type="submit" className="button primary" disabled={busy}>
        {busy ? 'Sending…' : 'Send application'}
      </button>
    </form>
  )
}
