import { useEffect, useRef, useState, type FormEvent } from 'react'
import { ApiError } from '../lib/api.ts'
import {
  CATEGORIES,
  EMPTY_DONATION_FORM,
  UNITS,
  createDonation,
  validateDonation,
  type DonationForm,
} from '../lib/donations.ts'
import type { Errors } from '../lib/validation.ts'
import Field from './Field.tsx'
import LocationFields from './LocationFields.tsx'

/** The pop-up form for listing a new donation. */
export default function AddDonationDialog({
  onClose,
  onCreated,
}: {
  onClose: () => void
  onCreated: () => void
}) {
  const dialogRef = useRef<HTMLDialogElement>(null)
  const [values, setValues] = useState<DonationForm>(EMPTY_DONATION_FORM)
  const [errors, setErrors] = useState<Errors<DonationForm>>({})
  const [formError, setFormError] = useState('')
  const [busy, setBusy] = useState(false)

  // Open as a real modal: the page behind is dimmed and Esc closes it.
  useEffect(() => {
    const dialog = dialogRef.current
    if (dialog && !dialog.open) dialog.showModal()
  }, [])

  function set<K extends keyof DonationForm>(key: K, value: DonationForm[K]) {
    setValues((current) => ({ ...current, [key]: value }))
    // Typing in a field clears its old error message.
    setErrors((current) => ({ ...current, [key]: undefined }))
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    setFormError('')
    const found = validateDonation(values)
    setErrors(found)
    if (Object.keys(found).length > 0) return

    setBusy(true)
    try {
      await createDonation(values)
      onCreated()
    } catch (err) {
      if (err instanceof ApiError) {
        setErrors(err.fields)
        setFormError(Object.keys(err.fields).length > 0 ? '' : err.message)
      } else {
        setFormError('Something went wrong. Please try again.')
      }
    } finally {
      setBusy(false)
    }
  }

  return (
    <dialog
      ref={dialogRef}
      className="modal"
      onClose={onClose}
      aria-labelledby="add-donation-title"
    >
      <form onSubmit={handleSubmit} noValidate>
        <div className="modal-head">
          <h2 id="add-donation-title">Add donation</h2>
          <button type="button" className="modal-close" onClick={onClose} aria-label="Close">
            ×
          </button>
        </div>

        <div className="modal-body">
          <Field label="What is it?" error={errors.title}>
            {(props) => (
              <input
                {...props}
                type="text"
                placeholder="e.g. Veg biryani"
                value={values.title}
                onChange={(e) => set('title', e.target.value)}
              />
            )}
          </Field>

          <Field label="Category" error={errors.category}>
            {(props) => (
              <select
                {...props}
                value={values.category}
                onChange={(e) => set('category', e.target.value)}
              >
                <option value="">Choose a category</option>
                {CATEGORIES.map((c) => (
                  <option key={c.value} value={c.value}>
                    {c.label}
                  </option>
                ))}
              </select>
            )}
          </Field>

          <div className="form-row">
            <Field label="Quantity" error={errors.quantity}>
              {(props) => (
                <input
                  {...props}
                  type="number"
                  min="0"
                  step="any"
                  inputMode="decimal"
                  value={values.quantity}
                  onChange={(e) => set('quantity', e.target.value)}
                />
              )}
            </Field>
            <Field label="Unit">
              {(props) => (
                <select
                  {...props}
                  value={values.unit}
                  onChange={(e) => set('unit', e.target.value)}
                >
                  {UNITS.map((u) => (
                    <option key={u.value} value={u.value}>
                      {u.label}
                    </option>
                  ))}
                </select>
              )}
            </Field>
          </div>

          <Field
            label="Expires at"
            error={errors.expiresAt}
            hint="After this time the food should not be collected."
          >
            {(props) => (
              <input
                {...props}
                type="datetime-local"
                value={values.expiresAt}
                onChange={(e) => set('expiresAt', e.target.value)}
              />
            )}
          </Field>

          <Field label="Pickup address" error={errors.pickupAddress}>
            {(props) => (
              <input
                {...props}
                type="text"
                autoComplete="street-address"
                value={values.pickupAddress}
                onChange={(e) => set('pickupAddress', e.target.value)}
              />
            )}
          </Field>

          <LocationFields
            lat={values.pickupLat}
            lng={values.pickupLng}
            latError={errors.pickupLat}
            lngError={errors.pickupLng}
            onLat={(v) => set('pickupLat', v)}
            onLng={(v) => set('pickupLng', v)}
            onBoth={(lat, lng) =>
              setValues((current) => ({ ...current, pickupLat: lat, pickupLng: lng }))
            }
          />

          <Field label="Notes (optional)" error={errors.notes}>
            {(props) => (
              <textarea
                {...props}
                rows={3}
                placeholder="e.g. Contains nuts. Bring a container."
                value={values.notes}
                onChange={(e) => set('notes', e.target.value)}
              />
            )}
          </Field>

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
          <button type="submit" className="primary" disabled={busy}>
            {busy ? 'Saving…' : 'Add donation'}
          </button>
        </div>
      </form>
    </dialog>
  )
}
