import type { Vehicle } from './applications.ts'

export type Point = { lat: number; lng: number }

/** One trip: how far, how long, and the road to draw (null when only a straight line is known). */
export type Leg = {
  distanceKm: number
  minutes: number
  /** The road as points from start to end, or null if no road route could be found. */
  path: Point[] | null
}

/** Straight-line distance between two points, in km. */
export function straightKm(a: Point, b: Point) {
  const rad = (deg: number) => (deg * Math.PI) / 180
  const dLat = rad(b.lat - a.lat)
  const dLng = rad(b.lng - a.lng)
  const h =
    Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2
  return 2 * 6371 * Math.asin(Math.min(1, Math.sqrt(h)))
}

// Typical speeds, for a rough time when a road route is not available.
const SPEED_KMH: Record<Vehicle, number> = { walking: 5, bike: 15, car: 30, van: 30 }

/** Which of the routing server's profiles matches how the volunteer travels. */
const PROFILE: Record<Vehicle, 'foot' | 'bike' | 'car'> = {
  walking: 'foot',
  bike: 'bike',
  car: 'car',
  van: 'car',
}

export const VEHICLE_WORDS: Record<Vehicle, string> = {
  walking: 'on foot',
  bike: 'by bike',
  car: 'by car',
  van: 'by van',
}

/**
 * The road route between two points, from the free OpenStreetMap routing service.
 * If it cannot be reached, falls back to the straight-line distance and a rough time.
 */
export async function getRoute(from: Point, to: Point, vehicle: Vehicle): Promise<Leg> {
  const url =
    `https://routing.openstreetmap.de/routed-${PROFILE[vehicle]}/route/v1/driving/` +
    `${from.lng},${from.lat};${to.lng},${to.lat}?overview=full&geometries=geojson`
  try {
    const res = await fetch(url)
    if (!res.ok) throw new Error(`routing ${res.status}`)
    const data = (await res.json()) as {
      routes?: {
        distance: number
        duration: number
        geometry: { coordinates: [number, number][] }
      }[]
    }
    const route = data.routes?.[0]
    if (!route) throw new Error('no route')
    return {
      distanceKm: route.distance / 1000,
      minutes: Math.max(1, Math.round(route.duration / 60)),
      path: route.geometry.coordinates.map(([lng, lat]) => ({ lat, lng })),
    }
  } catch {
    const km = straightKm(from, to)
    return {
      distanceKm: km,
      minutes: Math.max(1, Math.round((km / SPEED_KMH[vehicle]) * 60)),
      path: null,
    }
  }
}

/** "35 min", or "1 h 10 min". */
export function formatMinutes(minutes: number) {
  if (minutes < 60) return `${minutes} min`
  const hours = Math.floor(minutes / 60)
  const rest = minutes % 60
  return rest === 0 ? `${hours} h` : `${hours} h ${rest} min`
}
