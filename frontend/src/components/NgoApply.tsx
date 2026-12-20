import { useEffect, useState, type FormEvent } from 'react'
import { ApiError } from '../lib/api.ts'
import {
  EMPTY_NGO_FORM,
  applyAsNgo,
  getMyApplication,
  validateNgoForm,
  type MyApplication,
  type NgoForm,
} from '../lib/applications.ts'
import { withCountryCode } from '../lib/phone.ts'
import { formatDate } from '../lib/format.ts'
import { PendingCard, RejectedCard } from './ApplicationStatus.tsx'
import Field from './Field.tsx'
import LocationFields from './LocationFields.tsx'
import PhoneField from './PhoneField.tsx'

/** Shown on the NGO page to someone who is not an NGO yet: apply, or see how the application is going. */
export default function NgoApply() {
  const [application, setApplication] = useState<MyApplication | null>(null)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')

  useEffect(() => {
    let cancelled = false
    getMyApplication('ngo')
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
      <h2 className="page-title">Become an NGO</h2>
      <p className="lead">
        NGOs request surplus food from nearby donors. An admin reviews every application before the
        NGO role is given.
      </p>

      {loading ? null : loadError ? (
        <p className="error" role="alert">
          {loadError}
        </p>
      ) : application?.status === 'pending' ? (
        <PendingCard>
          You applied as <strong>{application.details.name}</strong> on{' '}
          {formatDate(application.createdAt)}. You will get access to the NGO page once an admin
          approves it.
        </PendingCard>
      ) : (
        <>
          {application?.status === 'rejected' && (
            <RejectedCard reason={application.rejectionReason} />
          )}
          <NgoApplyForm previous={application} onSent={setApplication} />
        </>
      )}
    </>
  )
}

function NgoApplyForm({
  previous,
  onSent,
}: {
  previous: MyApplication | null
  onSent: (application: MyApplication) => void
}) {
  // After a rejection, start from what they sent last time.
  const [values, setValues] = useState<NgoForm>(() =>
    previous
      ? {
          name: previous.details.name ?? '',
          address: previous.details.address ?? '',
          phone: previous.details.phone ? withCountryCode(previous.details.phone) : '',
          registrationNumber: previous.details.registrationNumber ?? '',
          lat: previous.details.lat === undefined ? '' : String(previous.details.lat),
          lng: previous.details.lng === undefined ? '' : String(previous.details.lng),
        }
      : EMPTY_NGO_FORM,
  )
  const [errors, setErrors] = useState<Partial<Record<keyof NgoForm, string>>>({})
  const [formError, setFormError] = useState('')
  const [busy, setBusy] = useState(false)

  function set(key: keyof NgoForm, value: string) {
    setValues((current) => ({ ...current, [key]: value }))
    setErrors((current) => ({ ...current, [key]: undefined }))
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    setFormError('')
    const found = validateNgoForm(values)
    setErrors(found)
    if (Object.keys(found).length > 0) return

    setBusy(true)
    try {
      const data = await applyAsNgo(values)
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
      <Field label="NGO name" error={errors.name}>
        {(props) => (
          <input
            {...props}
            type="text"
            value={values.name}
            onChange={(e) => set('name', e.target.value)}
          />
        )}
      </Field>
      <Field label="Address" error={errors.address}>
        {(props) => (
          <input
            {...props}
            type="text"
            autoComplete="street-address"
            value={values.address}
            onChange={(e) => set('address', e.target.value)}
          />
        )}
      </Field>
      <LocationFields
        lat={values.lat}
        lng={values.lng}
        latError={errors.lat}
        lngError={errors.lng}
        onLat={(v) => set('lat', v)}
        onLng={(v) => set('lng', v)}
        onBoth={(lat, lng) => {
          setValues((current) => ({ ...current, lat, lng }))
          setErrors((current) => ({ ...current, lat: undefined, lng: undefined }))
        }}
      />
      <PhoneField
        value={values.phone}
        error={errors.phone}
        hint="The admin may call to check your organization."
        onChange={(v) => set('phone', v)}
      />
      <Field
        label="Registration or license number (if any)"
        error={errors.registrationNumber}
        hint="Helps the admin verify you. Leave it empty if you do not have one."
      >
        {(props) => (
          <input
            {...props}
            type="text"
            value={values.registrationNumber}
            onChange={(e) => set('registrationNumber', e.target.value)}
          />
        )}
      </Field>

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
