import { api } from './api.ts'
import type { Vehicle } from './applications.ts'
import type { Point } from './routing.ts'

/** The pickup a volunteer is working on right now. */
export type Pickup = {
  id: string
  /** assigned = offered, waiting for a yes; accepted = on the way to the pickup. */
  status: 'assigned' | 'accepted' | 'picked_up'
  assignedAt: string
  acceptedAt: string | null
  pickedUpAt: string | null
  /** From the volunteer's home to the pickup address. */
  distanceKm: number
  donation: {
    id: string
    title: string
    notes: string | null
    category: string
    quantity: number
    unit: string
    expiresAt: string
    pickupAddress: string
    status: string
  }
  donor: { name: string }
  /** Where the food goes: the NGO the donor chose. */
  ngo: { name: string; address: string; phone: string } | null
  /** Where to go. Null while the pickup is only an offer. */
  route: { pickup: Point; ngo: Point | null } | null
}

export const PICKUP_LABELS: Record<Pickup['status'], string> = {
  assigned: 'Offered to you',
  accepted: 'Accepted',
  picked_up: 'Picked up',
}

export type VolunteerHome = {
  profile: {
    available: boolean
    area: string
    vehicle: Vehicle
    phone: string
    /** Home: the starting point when the device will not say where the volunteer is. */
    lat: number
    lng: number
  }
  current: Pickup | null
}

export function getVolunteerHome() {
  return api<VolunteerHome>('/api/volunteer/me')
}

export function setAvailability(available: boolean) {
  return api<VolunteerHome>('/api/volunteer/availability', { method: 'PUT', body: { available } })
}

export function acceptPickup(assignmentId: string) {
  return api<VolunteerHome>(`/api/volunteer/assignments/${assignmentId}/accept`, {
    method: 'POST',
  })
}

export function markPickedUp(assignmentId: string) {
  return api<VolunteerHome>(`/api/volunteer/assignments/${assignmentId}/picked-up`, {
    method: 'POST',
  })
}

export function markDelivered(assignmentId: string) {
  return api<VolunteerHome>(`/api/volunteer/assignments/${assignmentId}/delivered`, {
    method: 'POST',
  })
}

export function declinePickup(assignmentId: string) {
  return api<VolunteerHome>(`/api/volunteer/assignments/${assignmentId}/decline`, {
    method: 'POST',
  })
}
