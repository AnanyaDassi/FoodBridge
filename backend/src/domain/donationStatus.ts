export const DONATION_STATUSES = [
  "available",
  "requested",
  "approved",
  "assigned",
  "picked_up",
  "delivered",
  "cancelled",
  "expired",
] as const;

export type DonationStatus = (typeof DONATION_STATUSES)[number];

/** Not finished yet: still listed, or on its way. The rest (delivered, cancelled, expired) are history. */
export const ACTIVE_STATUSES: readonly DonationStatus[] = [
  "available",
  "requested",
  "approved",
  "assigned",
  "picked_up",
];

/**
 * The single source of truth for legal donation status transitions.
 *
 * available -> requested -> approved -> assigned -> picked_up -> delivered
 * cancelled is reachable from available/requested/approved/assigned
 * expired is reachable only from available (expiry time passes)
 */
const TRANSITIONS: Record<DonationStatus, readonly DonationStatus[]> = {
  available: ["requested", "cancelled", "expired"],
  requested: ["approved", "available", "cancelled"],
  approved: ["assigned", "cancelled"],
  assigned: ["picked_up", "approved", "cancelled"], // back to approved if the volunteer declines
  picked_up: ["delivered"],
  delivered: [],
  cancelled: [],
  expired: [],
};

export class IllegalTransitionError extends Error {
  constructor(
    public readonly from: DonationStatus,
    public readonly to: DonationStatus,
  ) {
    super(`Illegal donation status transition: ${from} -> ${to}`);
    this.name = "IllegalTransitionError";
  }
}

export function canTransition(from: DonationStatus, to: DonationStatus): boolean {
  return TRANSITIONS[from].includes(to);
}

/** Throws IllegalTransitionError if the transition is not allowed. */
export function assertTransition(from: DonationStatus, to: DonationStatus): void {
  if (!canTransition(from, to)) throw new IllegalTransitionError(from, to);
}
