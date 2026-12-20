import L from 'leaflet'
import { useEffect, useRef } from 'react'
import { createMap, pin } from '../lib/leafletMap.ts'
import type { Point } from '../lib/routing.ts'

/** A map with one pin: where something is right now. */
export default function PlaceMap({ at, label }: { at: Point; label: string }) {
  const elementRef = useRef<HTMLDivElement>(null)
  const mapRef = useRef<L.Map | null>(null)
  const markerRef = useRef<L.Marker | null>(null)

  // Make the map once, and remove it when the component goes away.
  useEffect(() => {
    if (!elementRef.current) return
    mapRef.current = createMap(elementRef.current)
    return () => {
      mapRef.current?.remove()
      mapRef.current = null
      markerRef.current = null
    }
  }, [])

  // Put the pin at the place, and move it if the place changes.
  useEffect(() => {
    const map = mapRef.current
    if (!map) return
    markerRef.current?.remove()
    markerRef.current = L.marker([at.lat, at.lng], { icon: pin('🍲'), title: label }).addTo(map)
    map.setView([at.lat, at.lng], 15)
  }, [at.lat, at.lng, label])

  return (
    <div className="route-map">
      <div ref={elementRef} className="route-map-canvas" aria-label={`Map: ${label}`} />
    </div>
  )
}
