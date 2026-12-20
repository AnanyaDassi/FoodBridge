import { api } from './api.ts'
import type { Errors } from './validation.ts'

export const CATEGORIES = [
  { value: 'cooked_meals', label: 'Cooked meals' },
  { value: 'bakery', label: 'Bakery' },
  { value: 'fruits_vegetables', label: 'Fruits and vegetables' },
  { value: 'dairy', label: 'Dairy' },
  { value: 'packaged', label: 'Packaged or dry goods' },
  { value: 'beverages', label: 'Beverages' },
  { value: 'other', label: 'Other' },
] as const

export const UNITS = [
  { value: 'plates', label: 'Plates' },
  { value: 'kg', label: 'Kg' },
  { value: 'packs', label: 'Packs' },
  { value: 'litres', label: 'Litres' },
  { value: 'items', label: 'Items' },
] as const

export const STATUS_LABELS: Record<string, string> = {
  available: 'Available',
  requested: 'Requested',
  approved: 'Approved',
  assigned: 'Volunteer assigned',
  picked_up: 'Picked up',
  delivered: 'Delivered',
  cancelled: 'Cancelled',
  expired: 'Expired',
}

/**
 * The words for a donation's status. A donation handed to a volunteer who has not said yes is
 * still waiting: the person only hears about a volunteer once they accept.
 */
export function donationStatusLabel(status: string, hasVolunteer: boolean) {
  if (status === 'assigned' && !hasVolunteer) return 'Waiting for a volunteer to accept'
  return STATUS_LABELS[status] ?? status
}

export const categoryLabel = (value: string) =>
  CATEGORIES.find((c) => c.value === value)?.label ?? value
export const unitLabel = (value: string) =>
  UNITS.find((u) => u.value === value)?.label.toLowerCase() ?? value

export type Donation = {
  id: string
  title: string
  notes: string | null
  category: string
  quantity: number
  unit: string
  expiresAt: string
  pickupAddress: string
  pickupLat: number
  pickupLng: number
  status: string
  createdAt: string
  // Only in the donor's own list:
  pendingRequests?: number
  approvedNgo?: { name: string; phone: string } | null
  volunteer?: { name: string; phone: string } | null
}

/** What the form holds. Everything is text, because that is what inputs give us. */
export type DonationForm = {
  title: string
  category: string
  quantity: string
  unit: string
  expiresAt: string // "2026-12-20T21:00", local time, from <input type="datetime-local">
  pickupAddress: string
  pickupLat: string
  pickupLng: string
  notes: string
}

export const EMPTY_DONATION_FORM: DonationForm = {
  title: '',
  category: '',
  quantity: '',
  unit: 'plates',
  expiresAt: '',
  pickupAddress: '',
  pickupLat: '',
  pickupLng: '',
  notes: '',
}

/** Quick checks while filling in the form. The API repeats all of them. */
export function validateDonation(values: DonationForm): Errors<DonationForm> {
  const errors: Errors<DonationForm> = {}
  if (!values.title.trim()) errors.title = 'Enter a title.'
  else if (values.title.trim().length > 100) errors.title = 'Use at most 100 characters.'
  if (!values.category) errors.category = 'Choose a category.'

  const quantity = Number(values.quantity)
  if (!values.quantity.trim() || Number.isNaN(quantity)) errors.quantity = 'Enter a quantity.'
  else if (quantity <= 0) errors.quantity = 'Quantity must be more than 0.'

  if (!values.expiresAt) errors.expiresAt = 'Choose when the food expires.'
  else if (new Date(values.expiresAt).getTime() <= Date.now()) {
    errors.expiresAt = 'The expiry time must be in the future.'
  }

  if (!values.pickupAddress.trim()) errors.pickupAddress = 'Enter the pickup address.'

  const lat = Number(values.pickupLat)
  if (!values.pickupLat.trim() || Number.isNaN(lat)) errors.pickupLat = 'Enter the latitude.'
  else if (lat < -90 || lat > 90) errors.pickupLat = 'Latitude is -90 to 90.'

  const lng = Number(values.pickupLng)
  if (!values.pickupLng.trim() || Number.isNaN(lng)) errors.pickupLng = 'Enter the longitude.'
  else if (lng < -180 || lng > 180) errors.pickupLng = 'Longitude is -180 to 180.'

  return errors
}

export function createDonation(values: DonationForm) {
  return api<{ donation: Donation }>('/api/donations', {
    method: 'POST',
    body: {
      title: values.title.trim(),
      notes: values.notes.trim() || undefined,
      category: values.category,
      quantity: Number(values.quantity),
      unit: values.unit,
      expiresAt: new Date(values.expiresAt).toISOString(),
      pickupAddress: values.pickupAddress.trim(),
      pickupLat: Number(values.pickupLat),
      pickupLng: Number(values.pickupLng),
    },
  })
}

export function listMyDonations() {
  return api<{ donations: Donation[] }>('/api/donations/mine')
}
