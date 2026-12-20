import L from 'leaflet'
import { useEffect, useMemo, useRef, useState } from 'react'
import type { Vehicle } from '../lib/applications.ts'
import { createMap, pin } from '../lib/leafletMap.ts'
import { VEHICLE_WORDS, formatMinutes, getRoute, type Leg, type Point } from '../lib/routing.ts'

/**
 * A map with the route from one place to another, and how far and how long it is.
 * Shows a straight line instead if the road route cannot be found.
 */
export default function RouteMap({
  from,
  to,
  fromLabel,
  toLabel,
  vehicle,
}: {
  from: Point
  to: Point
  fromLabel: string
  toLabel: string
  vehicle: Vehicle
}) {
  // The same place is the same point, even if the parent builds a new object for it.
  const start = useMemo(() => ({ lat: from.lat, lng: from.lng }), [from.lat, from.lng])
  const end = useMemo(() => ({ lat: to.lat, lng: to.lng }), [to.lat, to.lng])
  const [leg, setLeg] = useState<Leg | null>(null)
  const elementRef = useRef<HTMLDivElement>(null)
  const mapRef = useRef<L.Map | null>(null)
  const layerRef = useRef<L.LayerGroup | null>(null)

  // Ask for the route whenever the start, end or way of travelling changes.
  useEffect(() => {
    let cancelled = false
    getRoute(start, end, vehicle).then((found) => {
      if (!cancelled) setLeg(found)
    })
    return () => {
      cancelled = true
    }
  }, [start, end, vehicle])

  // Make the map once, and remove it when the component goes away.
  useEffect(() => {
    if (!elementRef.current) return
    const map = createMap(elementRef.current)
    layerRef.current = L.layerGroup().addTo(map)
    mapRef.current = map
    return () => {
      map.remove()
      mapRef.current = null
      layerRef.current = null
    }
  }, [])

  // Draw the two pins and the road (or a straight line) between them.
  useEffect(() => {
    const map = mapRef.current
    const layer = layerRef.current
    if (!map || !layer) return
    layer.clearLayers()
    const line: L.LatLngExpression[] = (leg?.path ?? [start, end]).map((p) => [p.lat, p.lng])
    L.polyline(line, {
      color: '#1f7a4d',
      weight: 5,
      opacity: 0.85,
      dashArray: leg?.path ? undefined : '8 8',
    }).addTo(layer)
    L.marker([start.lat, start.lng], { icon: pin('A'), title: fromLabel }).addTo(layer)
    L.marker([end.lat, end.lng], { icon: pin('B'), title: toLabel }).addTo(layer)
    map.fitBounds(L.latLngBounds([...line, [start.lat, start.lng], [end.lat, end.lng]]), {
      padding: [30, 30],
    })
  }, [leg, start, end, fromLabel, toLabel])

  return (
    <div className="route-map">
      <p className="route-summary" role="status">
        {leg ? (
          <>
            <strong>{leg.distanceKm.toFixed(1)} km</strong> · about{' '}
            <strong>{formatMinutes(leg.minutes)}</strong> {VEHICLE_WORDS[vehicle]}
            {!leg.path && <span className="hint"> (straight line, road route not available)</span>}
          </>
        ) : (
          'Finding the route…'
        )}
      </p>
      <div
        ref={elementRef}
        className="route-map-canvas"
        aria-label={`Map from ${fromLabel} to ${toLabel}`}
      />
      <p className="route-legend">
        <span className="map-key">A</span> {fromLabel} <span className="map-key">B</span> {toLabel}
      </p>
    </div>
  )
}
