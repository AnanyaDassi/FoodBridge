import { useEffect, useState, type FormEvent } from 'react'
import { ApiError } from '../lib/api.ts'
import {
  validateVolunteerForm,
  volunteerFormFrom,
  type VolunteerForm,
} from '../lib/applications.ts'
import {
  getVolunteerProfile,
  updateVolunteerProfile,
  volunteerNeedsApproval,
  type MyVolunteerProfile,
  type PendingVolunteerChange,
} from '../lib/settings.ts'
import { PendingCard } from './ApplicationStatus.tsx'
import ConfirmDialog from './ConfirmDialog.tsx'
import SaveRow from './SaveRow.tsx'
import VolunteerFields from './VolunteerFields.tsx'

/** What the form should show: the current details, with any waiting new phone laid over them. */
function formFor({ profile, pendingChange }: MyVolunteerProfile): VolunteerForm {
  return volunteerFormFrom({ ...profile, ...pendingChange })
}

/** Edit my volunteer details. */
export default function VolunteerSettings() {
  const [loaded, setLoaded] = useState<MyVolunteerProfile | null>(null)
  const [loadError, setLoadError] = useState('')

  useEffect(() => {
    let cancelled = false
    getVolunteerProfile()
      .then((data) => {
        if (!cancelled) setLoaded(data)
      })
      .catch(() => {
        if (!cancelled) setLoadError('Could not load your volunteer details. Please try again.')
      })
    return () => {
      cancelled = true
    }
  }, [])

  return (
    <section className="settings-section" aria-labelledby="settings-volunteer">
      <h2 id="settings-volunteer">Volunteer details</h2>
      {loadError ? (
        <p className="error" role="alert">
          {loadError}
        </p>
      ) : loaded ? (
        <VolunteerSettingsForm initial={loaded} />
      ) : null}
    </section>
  )
}

function VolunteerSettingsForm({ initial }: { initial: MyVolunteerProfile }) {
  // What is in use right now, and what an admin has not approved yet.
  const [current, setCurrent] = useState<VolunteerForm>(() => volunteerFormFrom(initial.profile))
  const [pending, setPending] = useState<PendingVolunteerChange | null>(initial.pendingChange)
  const [values, setValues] = useState<VolunteerForm>(() => formFor(initial))
  const [errors, setErrors] = useState<Partial<Record<keyof VolunteerForm, string>>>({})
  const [formError, setFormError] = useState('')
  const [saved, setSaved] = useState('')
  const [busy, setBusy] = useState(false)
  const [confirming, setConfirming] = useState(false)

  function set(key: keyof VolunteerForm, value: string) {
    setValues((existing) => ({ ...existing, [key]: value }))
    setErrors((existing) => ({ ...existing, [key]: undefined }))
    setSaved('')
  }

  function handleSubmit(event: FormEvent) {
    event.preventDefault()
    setFormError('')
    setSaved('')
    const found = validateVolunteerForm(values)
    setErrors(found)
    if (Object.keys(found).length > 0) return

    // A new phone number needs an admin: ask first.
    if (volunteerNeedsApproval(values, current)) setConfirming(true)
    else void send()
  }

  async function send() {
    const needsApproval = volunteerNeedsApproval(values, current)
    setBusy(true)
    try {
      const data = await updateVolunteerProfile(values)
      setCurrent(volunteerFormFrom(data.profile))
      setPending(data.pendingChange)
      setValues(formFor(data))
      setSaved(needsApproval ? 'Saved. Phone sent for approval.' : 'Saved.')
    } catch (err) {
      if (err instanceof ApiError) {
        setErrors(err.fields)
        setFormError(Object.keys(err.fields).length > 0 ? '' : err.message)
      } else {
        setFormError('Something went wrong. Please try again.')
      }
    } finally {
      setBusy(false)
      setConfirming(false)
    }
  }

  return (
    <>
      {pending && (
        <PendingCard>
          You asked to change your phone number. Until an admin approves it, your current number
          stays in use: <strong>{current.phone}</strong>.
        </PendingCard>
      )}
      <form className="settings-form" onSubmit={handleSubmit} noValidate>
        <VolunteerFields
          values={values}
          errors={errors}
          onChange={set}
          onLocation={(lat, lng) => {
            setValues((existing) => ({ ...existing, lat, lng }))
            setErrors((existing) => ({ ...existing, lat: undefined, lng: undefined }))
            setSaved('')
          }}
          idHint="Leave it empty if you prefer."
        />
        <p className="hint">
          A new phone number needs an admin's approval. Other changes apply straight away.
        </p>
        <SaveRow busy={busy} saved={saved} error={formError} />
      </form>
      {confirming && (
        <ConfirmDialog
          title="Send for approval?"
          confirmLabel="Yes, send for approval"
          busy={busy}
          onConfirm={() => void send()}
          onClose={() => !busy && setConfirming(false)}
        >
          <p>
            You changed your phone number. A new number needs an admin's approval. Your current
            number stays in use until it is approved.
          </p>
          <p>Are you sure?</p>
        </ConfirmDialog>
      )}
    </>
  )
}
