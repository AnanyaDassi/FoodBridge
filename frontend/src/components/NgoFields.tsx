import type { NgoForm } from '../lib/applications.ts'
import Field from './Field.tsx'
import LocationFields from './LocationFields.tsx'
import PhoneField from './PhoneField.tsx'

/** The fields describing an NGO: used when applying and when editing in settings. */
export default function NgoFields({
  values,
  errors,
  onChange,
  onLocation,
  phoneHint,
  registrationHint,
}: {
  values: NgoForm
  errors: Partial<Record<keyof NgoForm, string>>
  onChange: (key: keyof NgoForm, value: string) => void
  onLocation: (lat: string, lng: string) => void
  phoneHint: string
  registrationHint: string
}) {
  return (
    <>
      <Field label="NGO name" error={errors.name}>
        {(props) => (
          <input
            {...props}
            type="text"
            value={values.name}
            onChange={(e) => onChange('name', e.target.value)}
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
            onChange={(e) => onChange('address', e.target.value)}
          />
        )}
      </Field>
      <LocationFields
        lat={values.lat}
        lng={values.lng}
        latError={errors.lat}
        lngError={errors.lng}
        onLat={(v) => onChange('lat', v)}
        onLng={(v) => onChange('lng', v)}
        onBoth={onLocation}
      />
      <PhoneField
        value={values.phone}
        error={errors.phone}
        hint={phoneHint}
        onChange={(v) => onChange('phone', v)}
      />
      <Field
        label="Registration or license number (if any)"
        error={errors.registrationNumber}
        hint={registrationHint}
      >
        {(props) => (
          <input
            {...props}
            type="text"
            value={values.registrationNumber}
            onChange={(e) => onChange('registrationNumber', e.target.value)}
          />
        )}
      </Field>
    </>
  )
}
