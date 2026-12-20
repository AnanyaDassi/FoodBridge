import { api } from './api.ts'
import {
  ngoBody,
  volunteerBody,
  type NgoForm,
  type Vehicle,
  type VolunteerForm,
} from './applications.ts'
import type { User } from './authContext.ts'
import type { MyOrganization } from './organizations.ts'

export const updateName = (name: string) =>
  api<{ user: User }>('/api/auth/me', { method: 'PATCH', body: { name } })

export const updateOrganization = (values: NgoForm) =>
  api<MyOrganization>('/api/organizations/mine', {
    method: 'PUT',
    body: ngoBody(values),
  })

/** Everything a volunteer gave when applying. */
export type VolunteerProfile = {
  phone: string
  area: string
  lat: number
  lng: number
  vehicle: Vehicle
  idNumber: string | null
}

/** A new phone number that an admin has not approved yet. */
export type PendingVolunteerChange = { phone: string; createdAt: string }

export type MyVolunteerProfile = {
  profile: VolunteerProfile
  pendingChange: PendingVolunteerChange | null
}

export const getVolunteerProfile = () => api<MyVolunteerProfile>('/api/volunteer/profile')

export const updateVolunteerProfile = (values: VolunteerForm) =>
  api<MyVolunteerProfile>('/api/volunteer/profile', {
    method: 'PUT',
    body: volunteerBody(values),
  })

/** An NGO's new name, address, location or phone must be approved by an admin before it is used. */
export function ngoNeedsApproval(values: NgoForm, current: NgoForm) {
  return (
    values.name.trim() !== current.name.trim() ||
    values.address.trim() !== current.address.trim() ||
    values.phone.trim() !== current.phone.trim() ||
    // Compared as numbers, so "12.50" and "12.5" are the same place.
    Number(values.lat) !== Number(current.lat) ||
    Number(values.lng) !== Number(current.lng)
  )
}

/** A volunteer's new phone number must be approved by an admin before it is used. */
export function volunteerNeedsApproval(values: VolunteerForm, current: VolunteerForm) {
  return values.phone.trim() !== current.phone.trim()
}
