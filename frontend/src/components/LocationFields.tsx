import { useState } from 'react'
import Field from './Field.tsx'

/** Latitude and longitude boxes, plus a link that fills them from the browser's location. */
export default function LocationFields({
  lat,
  lng,
  latError,
  lngError,
  onLat,
  onLng,
  onBoth,
}: {
  lat: string
  lng: string
  latError?: string
  lngError?: string
  onLat: (value: string) => void
  onLng: (value: string) => void
  onBoth: (lat: string, lng: string) => void
}) {
  const [note, setNote] = useState('')

  function useMyLocation() {
    setNote('')
    if (!navigator.geolocation) {
      setNote('Your browser cannot share its location. Type the coordinates instead.')
      return
    }
    navigator.geolocation.getCurrentPosition(
      (position) =>
        onBoth(position.coords.latitude.toFixed(6), position.coords.longitude.toFixed(6)),
      () => setNote('Could not get your location. Type the coordinates instead.'),
    )
  }

  return (
    <>
      <div className="form-row">
        <Field label="Latitude" error={latError}>
          {(props) => (
            <input
              {...props}
              type="number"
              step="any"
              inputMode="decimal"
              value={lat}
              onChange={(e) => onLat(e.target.value)}
            />
          )}
        </Field>
        <Field label="Longitude" error={lngError}>
          {(props) => (
            <input
              {...props}
              type="number"
              step="any"
              inputMode="decimal"
              value={lng}
              onChange={(e) => onLng(e.target.value)}
            />
          )}
        </Field>
      </div>
      <p className="location-line">
        <button type="button" className="text-button" onClick={useMyLocation}>
          Use my current location
        </button>
        {note && <span className="hint"> {note}</span>}
      </p>
    </>
  )
}
