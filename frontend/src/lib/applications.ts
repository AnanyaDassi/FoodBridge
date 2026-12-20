import { api } from './api.ts'
import { isValidPhone, withCountryCode } from './phone.ts'

/** What an NGO told us when applying. Stored as free-form details, so every field may be missing. */
export type NgoDetails = {
  name?: string
  address?: string
  lat?: number
  lng?: number
  phone?: string
  registrationNumber?: string
}

/** What a volunteer told us when applying. */
export type VolunteerDetails = {
  phone?: string
  area?: string
  vehicle?: Vehicle
  idNumber?: string
}

export type Application = {
  id: string
  role: 'ngo' | 'volunteer'
  details: NgoDetails & VolunteerDetails
  createdAt: string
  /** True when someone who already has the role asks to change their details. */
  isChange: boolean
  /** For a change: what they have now, to compare with what they ask for. */
  current: {
    name?: string | null
    address?: string | null
    lat?: number | null
    lng?: number | null
    phone?: string | null
  } | null
  applicant: { id: string; name: string; email: string }
}

export type Vehicle = 'walking' | 'bike' | 'car' | 'van'

export const VEHICLES: { value: Vehicle; label: string }[] = [
  { value: 'walking', label: 'On foot' },
  { value: 'bike', label: 'Bike or scooter' },
  { value: 'car', label: 'Car' },
  { value: 'van', label: 'Van' },
]

export const PAGE_SIZE = 10

export function listPendingApplications(role: 'ngo' | 'volunteer', page: number) {
  return api<{ applications: Application[]; total: number; page: number; pageSize: number }>(
    `/api/admin/applications?role=${role}&page=${page}&pageSize=${PAGE_SIZE}`,
  )
}

export function approveApplication(id: string) {
  return api<{ status: 'approved' }>(`/api/admin/applications/${id}/approve`, { method: 'POST' })
}

export function rejectApplication(id: string, reason: string) {
  return api<{ status: 'rejected' }>(`/api/admin/applications/${id}/reject`, {
    method: 'POST',
    body: { reason },
  })
}

/** An application as its own applicant sees it. */
export type MyApplication = {
  id: string
  role: 'ngo' | 'volunteer'
  status: 'pending' | 'approved' | 'rejected'
  details: NgoDetails & VolunteerDetails & { lat?: number; lng?: number }
  createdAt: string
  reviewedAt: string | null
  rejectionReason: string | null
}

export function getMyApplication(role: 'ngo' | 'volunteer') {
  return api<{ application: MyApplication | null }>(`/api/applications/mine?role=${role}`)
}

/** What the NGO application form holds. Everything is text, because that is what inputs give us. */
export type NgoForm = {
  name: string
  address: string
  phone: string
  registrationNumber: string
  lat: string
  lng: string
}

export const EMPTY_NGO_FORM: NgoForm = {
  name: '',
  address: '',
  phone: '',
  registrationNumber: '',
  lat: '',
  lng: '',
}

export function validateNgoForm(values: NgoForm): Partial<Record<keyof NgoForm, string>> {
  const errors: Partial<Record<keyof NgoForm, string>> = {}
  if (!values.name.trim()) errors.name = 'Enter the NGO name.'
  if (!values.address.trim()) errors.address = 'Enter the address.'
  if (!values.phone.trim()) errors.phone = 'Enter a phone number.'
  else if (!isValidPhone(values.phone)) errors.phone = 'Enter a valid phone number.'

  const lat = Number(values.lat)
  if (!values.lat.trim() || Number.isNaN(lat)) errors.lat = 'Enter the latitude.'
  else if (lat < -90 || lat > 90) errors.lat = 'Latitude is -90 to 90.'

  const lng = Number(values.lng)
  if (!values.lng.trim() || Number.isNaN(lng)) errors.lng = 'Enter the longitude.'
  else if (lng < -180 || lng > 180) errors.lng = 'Longitude is -180 to 180.'
  return errors
}

/** What the API wants for an NGO's details, from the form's text. */
export function ngoBody(values: NgoForm) {
  return {
    name: values.name.trim(),
    address: values.address.trim(),
    phone: values.phone.trim(),
    registrationNumber: values.registrationNumber.trim() || undefined,
    lat: Number(values.lat),
    lng: Number(values.lng),
  }
}

/** Fills the NGO form from saved details (an earlier application, or the organization). */
export function ngoFormFrom(details: {
  name?: string
  address?: string
  phone?: string
  registrationNumber?: string | null
  lat?: number
  lng?: number
}): NgoForm {
  return {
    name: details.name ?? '',
    address: details.address ?? '',
    phone: details.phone ? withCountryCode(details.phone) : '',
    registrationNumber: details.registrationNumber ?? '',
    lat: details.lat === undefined ? '' : String(details.lat),
    lng: details.lng === undefined ? '' : String(details.lng),
  }
}

export function applyAsNgo(values: NgoForm) {
  return api<{ application: MyApplication }>('/api/applications/ngo', {
    method: 'POST',
    body: ngoBody(values),
  })
}

/** What the volunteer application form holds. Everything is text, because that is what inputs give us. */
export type VolunteerForm = {
  phone: string
  area: string
  lat: string
  lng: string
  vehicle: Vehicle | ''
  idNumber: string
}

export const EMPTY_VOLUNTEER_FORM: VolunteerForm = {
  phone: '',
  area: '',
  lat: '',
  lng: '',
  vehicle: '',
  idNumber: '',
}

export function validateVolunteerForm(
  values: VolunteerForm,
): Partial<Record<keyof VolunteerForm, string>> {
  const errors: Partial<Record<keyof VolunteerForm, string>> = {}
  if (!values.phone.trim()) errors.phone = 'Enter a phone number.'
  else if (!isValidPhone(values.phone)) errors.phone = 'Enter a valid phone number.'
  if (!values.area.trim()) errors.area = 'Enter your area or city.'
  if (!values.vehicle) errors.vehicle = 'Choose how you will travel.'

  const lat = Number(values.lat)
  if (!values.lat.trim() || Number.isNaN(lat)) errors.lat = 'Enter the latitude.'
  else if (lat < -90 || lat > 90) errors.lat = 'Latitude is -90 to 90.'

  const lng = Number(values.lng)
  if (!values.lng.trim() || Number.isNaN(lng)) errors.lng = 'Enter the longitude.'
  else if (lng < -180 || lng > 180) errors.lng = 'Longitude is -180 to 180.'
  return errors
}

/** What the API wants for a volunteer's details, from the form's text. */
export function volunteerBody(values: VolunteerForm) {
  return {
    phone: values.phone.trim(),
    area: values.area.trim(),
    vehicle: values.vehicle,
    idNumber: values.idNumber.trim() || undefined,
    lat: Number(values.lat),
    lng: Number(values.lng),
  }
}

/** Fills the volunteer form from saved details (an earlier application, or the profile). */
export function volunteerFormFrom(details: {
  phone?: string
  area?: string
  vehicle?: Vehicle
  idNumber?: string | null
  lat?: number
  lng?: number
}): VolunteerForm {
  return {
    phone: details.phone ? withCountryCode(details.phone) : '',
    area: details.area ?? '',
    vehicle: details.vehicle ?? '',
    idNumber: details.idNumber ?? '',
    lat: details.lat === undefined ? '' : String(details.lat),
    lng: details.lng === undefined ? '' : String(details.lng),
  }
}

export function applyAsVolunteer(values: VolunteerForm) {
  return api<{ application: MyApplication }>('/api/applications/volunteer', {
    method: 'POST',
    body: volunteerBody(values),
  })
}
