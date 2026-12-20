import { api } from './api.ts'
import { STATUS_LABELS } from './donations.ts'
import { REQUEST_LABELS, type RequestStatus } from './requests.ts'

export type SearchResult = {
  kind: 'donation' | 'request' | 'available' | 'pickup' | 'application'
  id: string
  title: string
  /** The status in the database's words, if it has one. */
  status: string | null
  detail: string | null
  /** The page it lives on, like "/donor". */
  link: string
}

export const searchEverything = (q: string) =>
  api<{ results: SearchResult[] }>(`/api/search?q=${encodeURIComponent(q)}`).then((d) => d.results)

/** The heading each kind of result is listed under, in the order they appear. */
export const KIND_HEADINGS: Record<SearchResult['kind'], string> = {
  donation: 'My donations',
  request: 'My requests',
  available: 'Available food',
  pickup: 'My pickups',
  application: 'Applications',
}

const PICKUP_LABELS: Record<string, string> = {
  assigned: 'Assigned',
  picked_up: 'Picked up',
  delivered: 'Delivered',
  declined: 'Declined',
}

const APPLICATION_LABELS: Record<string, string> = {
  ngo: 'NGO application',
  volunteer: 'Volunteer application',
  change: 'Change request',
}

export const MIN_SEARCH_LENGTH = 2

/** The words shown beside a result's title. */
export function statusLabel(result: SearchResult) {
  const status = result.status ?? ''
  switch (result.kind) {
    case 'donation':
      return STATUS_LABELS[status] ?? status
    case 'request':
      return REQUEST_LABELS[status as RequestStatus] ?? status
    case 'pickup':
      return PICKUP_LABELS[status] ?? status
    case 'application':
      return APPLICATION_LABELS[status] ?? status
    default:
      return status
  }
}
