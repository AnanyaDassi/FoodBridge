export interface LatLng {
  lat: number;
  lng: number;
}

const EARTH_RADIUS_KM = 6371;
const toRad = (deg: number) => (deg * Math.PI) / 180;
const toDeg = (rad: number) => (rad * 180) / Math.PI;

/**
 * Great-circle distance between two points in kilometres.
 * Time: O(1). Space: O(1).
 */
export function haversineKm(a: LatLng, b: LatLng): number {
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.min(1, Math.sqrt(h)));
}

export interface BoundingBox {
  minLat: number;
  maxLat: number;
  minLng: number;
  maxLng: number;
}

/**
 * Cheap rectangle around a point containing every point within `radiusKm`.
 * Used as a pre-filter before exact Haversine checks. Does not handle the
 * antimeridian or the poles (fine for a city-scale app).
 * Time: O(1).
 */
export function boundingBox(center: LatLng, radiusKm: number): BoundingBox {
  const dLat = toDeg(radiusKm / EARTH_RADIUS_KM);
  const dLng = toDeg(radiusKm / (EARTH_RADIUS_KM * Math.cos(toRad(center.lat))));
  return {
    minLat: center.lat - dLat,
    maxLat: center.lat + dLat,
    minLng: center.lng - dLng,
    maxLng: center.lng + dLng,
  };
}

export function inBoundingBox(p: LatLng, box: BoundingBox): boolean {
  return p.lat >= box.minLat && p.lat <= box.maxLat && p.lng >= box.minLng && p.lng <= box.maxLng;
}

/**
 * Items within `radiusKm` of `center`, nearest first.
 * Bounding box first (O(n) cheap), then Haversine on survivors, then sort.
 * Time: O(n + k log k) for k survivors.
 */
export function withinRadius<T extends LatLng>(
  items: readonly T[],
  center: LatLng,
  radiusKm: number,
): Array<T & { distanceKm: number }> {
  const box = boundingBox(center, radiusKm);
  return items
    .filter((i) => inBoundingBox(i, box))
    .map((i) => ({ ...i, distanceKm: haversineKm(center, i) }))
    .filter((i) => i.distanceKm <= radiusKm)
    .sort((a, b) => a.distanceKm - b.distanceKm);
}
