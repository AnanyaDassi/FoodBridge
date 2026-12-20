import L from 'leaflet'
import 'leaflet/dist/leaflet.css'

/** A round pin with a short label, drawn with CSS so no image files are needed. */
export const pin = (label: string) =>
  L.divIcon({
    className: 'map-pin',
    html: `<span>${label}</span>`,
    iconSize: [30, 30],
    iconAnchor: [15, 15],
  })

/** An empty OpenStreetMap map inside the given element. */
export function createMap(element: HTMLElement) {
  const map = L.map(element, { scrollWheelZoom: false })
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 19,
    attribution:
      '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
  }).addTo(map)
  return map
}
