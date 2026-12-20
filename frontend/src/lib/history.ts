import { api } from './api.ts'
import type { Donation } from './donations.ts'
import type { RequestStatus } from './requests.ts'

export const HISTORY_PAGE_SIZE = 10

type Page<T> = { total: number; page: number; pageSize: number } & T

/** A donation of mine that is over: delivered, cancelled or expired. */
export type PastDonation = Donation & {
  approvedNgo: { name: string } | null
  volunteer: { name: string } | null
  /** When the food was delivered, or when the donation ended otherwise. */
  finishedAt: string
}

/** A request my organization made that is over. */
export type PastRequest = {
  id: string
  status: RequestStatus
  createdAt: string
  decidedAt: string | null
  deliveredAt: string | null
  volunteer: { name: string } | null
  donation: {
    id: string
    title: string
    category: string
    quantity: number
    unit: string
    /** Only for the NGO the donor chose. */
    pickupAddress: string | null
    status: string
  }
}

/** A pickup I delivered or declined. */
export type PastPickup = {
  id: string
  status: 'delivered' | 'declined'
  assignedAt: string
  finishedAt: string
  donation: {
    id: string
    title: string
    category: string
    quantity: number
    unit: string
    pickupAddress: string
  }
  donor: { name: string }
  ngo: { name: string } | null
}

const query = (page: number) => `?page=${page}&pageSize=${HISTORY_PAGE_SIZE}`

export const listPastDonations = (page: number) =>
  api<Page<{ donations: PastDonation[] }>>(`/api/donations/history${query(page)}`).then((d) => ({
    items: d.donations,
    total: d.total,
  }))

export const listPastRequests = (page: number) =>
  api<Page<{ requests: PastRequest[] }>>(`/api/requests/history${query(page)}`).then((d) => ({
    items: d.requests,
    total: d.total,
  }))

export const listPastPickups = (page: number) =>
  api<Page<{ pickups: PastPickup[] }>>(`/api/volunteer/history${query(page)}`).then((d) => ({
    items: d.pickups,
    total: d.total,
  }))
