import { useState } from 'react'
import { COUNTRIES, joinPhone, splitPhone } from '../lib/phone.ts'
import Field from './Field.tsx'

/**
 * A country dropdown next to the phone number.
 * The value is one text, like "+91 98765 43210", and empty until a number is typed.
 */
export default function PhoneField({
  value,
  error,
  hint,
  onChange,
}: {
  value: string
  error?: string
  hint?: string
  onChange: (value: string) => void
}) {
  // Keep the chosen country even while the number box is empty.
  const [country, setCountry] = useState(() => splitPhone(value).country)
  const number = splitPhone(value).number

  return (
    <Field label="Phone" error={error} hint={hint}>
      {(props) => (
        <div className="phone-row">
          <select
            aria-label="Country"
            value={country}
            onChange={(e) => {
              const next = e.target.value as typeof country
              setCountry(next)
              onChange(joinPhone(next, number))
            }}
          >
            {COUNTRIES.map((c) => (
              <option key={c.iso} value={c.iso}>
                {c.name} ({c.code})
              </option>
            ))}
          </select>
          <input
            {...props}
            type="text"
            inputMode="tel"
            autoComplete="tel-national"
            value={number}
            onChange={(e) => onChange(joinPhone(country, e.target.value))}
          />
        </div>
      )}
    </Field>
  )
}
