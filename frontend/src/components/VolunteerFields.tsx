import { VEHICLES, type VolunteerForm } from '../lib/applications.ts'
import Field from './Field.tsx'
import LocationFields from './LocationFields.tsx'
import PhoneField from './PhoneField.tsx'

/** The fields describing a volunteer: used when applying and when editing in settings. */
export default function VolunteerFields({
  values,
  errors,
  onChange,
  onLocation,
  idHint,
}: {
  values: VolunteerForm
  errors: Partial<Record<keyof VolunteerForm, string>>
  onChange: (key: keyof VolunteerForm, value: string) => void
  onLocation: (lat: string, lng: string) => void
  idHint: string
}) {
  return (
    <>
      <PhoneField
        value={values.phone}
        error={errors.phone}
        hint="Donors and NGOs may call you at pickup."
        onChange={(v) => onChange('phone', v)}
      />
      <Field label="Area or city" error={errors.area} hint="Where you can usually pick up from.">
        {(props) => (
          <input
            {...props}
            type="text"
            value={values.area}
            onChange={(e) => onChange('area', e.target.value)}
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
      <Field label="How will you travel?" error={errors.vehicle}>
        {(props) => (
          <select
            {...props}
            value={values.vehicle}
            onChange={(e) => onChange('vehicle', e.target.value)}
          >
            <option value="">Choose…</option>
            {VEHICLES.map((vehicle) => (
              <option key={vehicle.value} value={vehicle.value}>
                {vehicle.label}
              </option>
            ))}
          </select>
        )}
      </Field>
      <Field label="ID number (if any)" error={errors.idNumber} hint={idHint}>
        {(props) => (
          <input
            {...props}
            type="text"
            value={values.idNumber}
            onChange={(e) => onChange('idNumber', e.target.value)}
          />
        )}
      </Field>
    </>
  )
}
