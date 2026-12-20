import { api } from './api.ts'
import type { Donation } from './donations.ts'

/** A donation as an NGO sees it in the list of food it can ask for. */
export type AvailableDonation = Donation & {
  distanceKm: number
  myRequest: RequestStatus | null
}

export type RequestStatus = 'pending' | 'approved' | 'declined'

export const REQUEST_LABELS: Record<RequestStatus, string> = {
  pending: 'Waiting for the donor',
  approved: 'Approved',
  declined: 'Declined',
}

/**
 * What an NGO reads on an approved request: waiting for the pickup, on the way, then delivered.
 * `detail` says a little more while the food has not been collected yet.
 */
export function requestProgress(donationStatus: string, hasVolunteer: boolean) {
  if (donationStatus === 'picked_up') return { label: 'On the way', detail: null }
  if (donationStatus === 'delivered') return { label: 'Delivered', detail: null }
  const detail =
    donationStatus === 'assigned'
      ? hasVolunteer
        ? 'Volunteer accepted and is going to collect it'
        : 'Waiting for a volunteer to accept'
      : 'Looking for a volunteer'
  return { label: 'Waiting for pickup', detail }
}

export const AVAILABLE_PAGE_SIZE = 10

/** What the NGO has chosen in the filter menu. "" means that filter is off. */
export type AvailableFilters = { category: string; maxKm: string; maxHours: string }

/** New visits start with "within 50 km". The NGO can switch it off to see everything. */
export const DEFAULT_FILTERS: AvailableFilters = { category: '', maxKm: '50', maxHours: '' }

/** How many filters are switched on. */
export function countFilters(filters: AvailableFilters) {
  return [filters.category, filters.maxKm, filters.maxHours].filter(Boolean).length
}

export function listAvailableDonations(filters: AvailableFilters, page: number) {
  const params = new URLSearchParams({ page: String(page), pageSize: String(AVAILABLE_PAGE_SIZE) })
  if (filters.category) params.set('category', filters.category)
  if (filters.maxKm) params.set('maxKm', filters.maxKm)
  if (filters.maxHours) params.set('maxHours', filters.maxHours)
  return api<{ donations: AvailableDonation[]; total: number; page: number; pageSize: number }>(
    `/api/donations/available?${params}`,
  )
}

export function requestDonation(donationId: string) {
  return api<{ request: { id: string; status: RequestStatus } }>('/api/requests', {
    method: 'POST',
    body: { donationId },
  })
}

/** One of my organization's requests, with the donation it is about. */
export type MyRequest = {
  id: string
  status: RequestStatus
  createdAt: string
  decidedAt: string | null
  /** Who is collecting the food, once the donor approved and a volunteer was found. */
  volunteer: { name: string; phone: string } | null
  donation: {
    id: string
    title: string
    category: string
    quantity: number
    unit: string
    expiresAt: string
    pickupAddress: string
    status: string
  }
}

export function listMyRequests() {
  return api<{ requests: MyRequest[] }>('/api/requests/mine')
}

/** An NGO asking for one of my donations, as the donor sees it. */
export type DonationRequest = {
  id: string
  status: RequestStatus
  createdAt: string
  ngo: { name: string; address: string; phone: string }
  distanceKm: number
}

export const REQUESTS_PAGE_SIZE = 5

export function listRequestsForDonation(donationId: string, page: number) {
  return api<{ requests: DonationRequest[]; total: number; page: number; pageSize: number }>(
    `/api/requests/by-donation/${donationId}?page=${page}&pageSize=${REQUESTS_PAGE_SIZE}`,
  )
}

export function approveRequest(requestId: string) {
  return api<{ status: 'approved'; volunteerAssigned: boolean }>(
    `/api/requests/${requestId}/approve`,
    { method: 'POST' },
  )
}

export function rejectRequest(requestId: string) {
  return api<{ status: 'declined'; donationStatus: string }>(`/api/requests/${requestId}/reject`, {
    method: 'POST',
  })
}
