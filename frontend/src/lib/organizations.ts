import { api } from './api.ts'

export type Organization = {
  id: string
  name: string
  address: string
  lat: number
  lng: number
  phone: string
  registrationNumber: string | null
}

export function getMyOrganization() {
  return api<MyOrganization>('/api/organizations/mine')
}

/** A new name, address, location and phone that an admin has not approved yet. */
export type PendingNgoChange = {
  name: string
  address: string
  lat: number
  lng: number
  phone: string
  createdAt: string
}

export type MyOrganization = { organization: Organization; pendingChange: PendingNgoChange | null }
