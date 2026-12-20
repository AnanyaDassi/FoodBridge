import { useEffect, useState, type FormEvent } from 'react'
import { ApiError } from '../lib/api.ts'
import { ngoFormFrom, validateNgoForm, type NgoForm } from '../lib/applications.ts'
import {
  getMyOrganization,
  type MyOrganization,
  type PendingNgoChange,
} from '../lib/organizations.ts'
import { ngoNeedsApproval, updateOrganization } from '../lib/settings.ts'
import ConfirmDialog from './ConfirmDialog.tsx'
import NgoFields from './NgoFields.tsx'
import { PendingCard } from './ApplicationStatus.tsx'
import SaveRow from './SaveRow.tsx'

/** What the form should show: the current details, with any waiting change laid over them. */
function formFor({ organization, pendingChange }: MyOrganization): NgoForm {
  return ngoFormFrom({ ...organization, ...pendingChange })
}

/** Edit my organization's details. */
export default function NgoSettings() {
  const [loaded, setLoaded] = useState<MyOrganization | null>(null)
  const [loadError, setLoadError] = useState('')

  useEffect(() => {
    let cancelled = false
    getMyOrganization()
      .then((data) => {
        if (!cancelled) setLoaded(data)
      })
      .catch(() => {
        if (!cancelled) setLoadError('Could not load your organization. Please try again.')
      })
    return () => {
      cancelled = true
    }
  }, [])

  return (
    <section className="settings-section" aria-labelledby="settings-ngo">
      <h2 id="settings-ngo">NGO details</h2>
      {loadError ? (
        <p className="error" role="alert">
          {loadError}
        </p>
      ) : loaded ? (
        <NgoSettingsForm initial={loaded} />
      ) : null}
    </section>
  )
}

function NgoSettingsForm({ initial }: { initial: MyOrganization }) {
  // What is in use right now, and what an admin has not approved yet.
  const [current, setCurrent] = useState<NgoForm>(() => ngoFormFrom(initial.organization))
  const [pending, setPending] = useState<PendingNgoChange | null>(initial.pendingChange)
  const [values, setValues] = useState<NgoForm>(() => formFor(initial))
  const [errors, setErrors] = useState<Partial<Record<keyof NgoForm, string>>>({})
  const [formError, setFormError] = useState('')
  const [saved, setSaved] = useState('')
  const [busy, setBusy] = useState(false)
  const [confirming, setConfirming] = useState(false)

  function set(key: keyof NgoForm, value: string) {
    setValues((existing) => ({ ...existing, [key]: value }))
    setErrors((existing) => ({ ...existing, [key]: undefined }))
    setSaved('')
  }

  function handleSubmit(event: FormEvent) {
    event.preventDefault()
    setFormError('')
    setSaved('')
    const found = validateNgoForm(values)
    setErrors(found)
    if (Object.keys(found).length > 0) return

    // A new name, address or phone needs an admin: ask first.
    if (ngoNeedsApproval(values, current)) setConfirming(true)
    else void send()
  }

  async function send() {
    const needsApproval = ngoNeedsApproval(values, current)
    setBusy(true)
    try {
      const data = await updateOrganization(values)
      setCurrent(ngoFormFrom(data.organization))
      setPending(data.pendingChange)
      setValues(formFor(data))
      setSaved(needsApproval ? 'Saved. Sent for approval.' : 'Saved.')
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
          You asked to change your NGO name, address, location or phone. Until an admin approves it,
          your current details stay in use: <strong>{current.name}</strong>, {current.address},{' '}
          {current.phone}.
        </PendingCard>
      )}
      <form className="settings-form" onSubmit={handleSubmit} noValidate>
        <NgoFields
          values={values}
          errors={errors}
          onChange={set}
          onLocation={(lat, lng) => {
            setValues((existing) => ({ ...existing, lat, lng }))
            setErrors((existing) => ({ ...existing, lat: undefined, lng: undefined }))
            setSaved('')
          }}
          phoneHint="Donors may call this number about a pickup. A new number needs approval."
          registrationHint="Leave it empty if you do not have one."
        />
        <p className="hint">
          A new NGO name, address, location or phone number needs an admin's approval. The
          registration number changes straight away.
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
            You changed your NGO name, address, location or phone. These changes need an admin's
            approval. Your current details stay in use until it is approved.
          </p>
          <p>Are you sure?</p>
        </ConfirmDialog>
      )}
    </>
  )
}
