import { api } from './api.ts'
import type { Vehicle } from './applications.ts'

/** The pickup a volunteer is working on right now. */
export type Pickup = {
  id: string
  status: 'assigned' | 'picked_up'
  assignedAt: string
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
}

export type VolunteerHome = {
  profile: { available: boolean; area: string; vehicle: Vehicle; phone: string }
  current: Pickup | null
}

export function getVolunteerHome() {
  return api<VolunteerHome>('/api/volunteer/me')
}

export function setAvailability(available: boolean) {
  return api<VolunteerHome>('/api/volunteer/availability', { method: 'PUT', body: { available } })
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
