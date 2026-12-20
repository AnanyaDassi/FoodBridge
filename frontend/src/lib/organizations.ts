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
  return api<{ organization: Organization }>('/api/organizations/mine')
}
