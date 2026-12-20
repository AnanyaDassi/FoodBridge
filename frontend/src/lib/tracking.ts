import { api } from './api.ts'
import type { Vehicle } from './applications.ts'

export type TrackStage =
  | 'waiting_for_ngo'
  | 'waiting_for_volunteer'
  | 'offered'
  | 'going_to_pickup'
  | 'on_the_way'
  | 'delivered'
  | 'cancelled'
  | 'expired'

/** One donation's journey, as its donor or its NGO sees it. */
export type Tracking = {
  viewer: 'donor' | 'ngo'
  stage: TrackStage
  /** Where the food is: at the donor's, on the road to the NGO, or at the NGO. */
  foodAt: 'pickup' | 'road' | 'ngo'
  donation: {
    id: string
    title: string
    category: string
    quantity: number
    unit: string
    expiresAt: string
    status: string
    pickupAddress: string
    pickupLat: number
    pickupLng: number
  }
  donor: { name: string }
  ngo: { name: string; address: string; phone: string; lat: number; lng: number } | null
  /** Only once the volunteer has accepted. */
  volunteer: {
    name: string
    phone: string
    vehicle: Vehicle
    acceptedAt: string | null
    pickedUpAt: string | null
    deliveredAt: string | null
  } | null
}

export const STAGE_TEXT: Record<TrackStage, { title: string; detail: string }> = {
  waiting_for_ngo: {
    title: 'Waiting for an NGO',
    detail: 'The food is still with the donor. No NGO has been chosen yet.',
  },
  waiting_for_volunteer: {
    title: 'Looking for a volunteer',
    detail: 'The food is still with the donor. We are looking for a volunteer nearby.',
  },
  offered: {
    title: 'Waiting for a volunteer to accept',
    detail:
      'The food is still with the donor. A volunteer has been asked; their details show here once they accept.',
  },
  going_to_pickup: {
    title: 'Volunteer is on the way to collect',
    detail: 'The food is still with the donor until the volunteer picks it up.',
  },
  on_the_way: {
    title: 'On its way to the NGO',
    detail: 'The volunteer has the food and is taking it to the NGO.',
  },
  delivered: { title: 'Delivered', detail: 'The food reached the NGO.' },
  cancelled: { title: 'Cancelled', detail: 'This donation was cancelled.' },
  expired: { title: 'Expired', detail: 'This donation expired before it was collected.' },
}

export function getTracking(donationId: string) {
  return api<Tracking>(`/api/track/${donationId}`)
}
