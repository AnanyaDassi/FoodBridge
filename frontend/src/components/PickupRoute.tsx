import { useEffect, useState } from 'react'
import type { Vehicle } from '../lib/applications.ts'
import { getDeviceLocation } from '../lib/location.ts'
import type { Point } from '../lib/routing.ts'
import RouteMap from './RouteMap.tsx'

/**
 * The way from where the volunteer is now to the pickup. Uses the phone or computer's location
 * if they allow it, and their home if they do not.
 */
export default function PickupRoute({
  home,
  pickup,
  vehicle,
}: {
  home: Point
  pickup: Point
  vehicle: Vehicle
}) {
  // undefined = still asking, null = could not find out
  const [device, setDevice] = useState<Point | null | undefined>(undefined)

  useEffect(() => {
    let cancelled = false
    getDeviceLocation().then((found) => {
      if (!cancelled) setDevice(found)
    })
    return () => {
      cancelled = true
    }
  }, [])

  if (device === undefined) return <p className="hint">Finding where you are…</p>

  return (
    <>
      <RouteMap
        from={device ?? home}
        to={pickup}
        fromLabel={device ? 'You are here' : 'Your home'}
        toLabel="Pickup"
        vehicle={vehicle}
      />
      {!device && (
        <p className="hint">
          We could not get your current location, so the route starts from your home. Allow location
          access in your browser to start from where you are.
        </p>
      )}
    </>
  )
}
