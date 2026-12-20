import { and, asc, eq, gt, inArray, notExists, or, sql } from "drizzle-orm";
import { haversineKm } from "../algorithms/haversine.js";
import { db } from "../db/client.js";
import { isUniqueViolation } from "../db/errors.js";
import { assignments, donations, userRoles, volunteerProfiles } from "../db/schema.js";
import { assertTransition } from "./donationStatus.js";

/** Either the database itself or a transaction. */
export type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
type Donation = typeof donations.$inferSelect;

const MAX_WAITING_TRIED = 50;

/** A volunteer is only given pickups this close (in km, straight line) to the home they gave. */
export const MAX_ASSIGN_KM = 30;

/**
 * Give an approved donation to the nearest free volunteer.
 *
 * A volunteer is free when they have switched "available" on, hold the volunteer role,
 * live within MAX_ASSIGN_KM of the pickup, have no pickup in progress and have not
 * already declined this donation.
 * Returns true if someone was assigned. If nobody is free the donation stays approved and
 * is tried again when a volunteer becomes free (see assignWaiting).
 *
 * The caller must hold the donation row locked (select ... for update) inside a transaction.
 */
export async function tryAssign(tx: Tx, donation: Donation): Promise<boolean> {
  if (donation.status !== "approved" || donation.expiresAt.getTime() <= Date.now()) return false;

  const free = await tx
    .select({ userId: volunteerProfiles.userId, lat: volunteerProfiles.lat, lng: volunteerProfiles.lng })
    .from(volunteerProfiles)
    .innerJoin(
      userRoles,
      and(eq(userRoles.userId, volunteerProfiles.userId), eq(userRoles.role, "volunteer")),
    )
    .where(
      and(
        eq(volunteerProfiles.available, true),
        notExists(
          tx
            .select({ one: sql`1` })
            .from(assignments)
            .where(
              and(
                eq(assignments.volunteerUserId, volunteerProfiles.userId),
                // busy with another pickup, or already said no to this one
                or(
                  inArray(assignments.status, ["assigned", "picked_up"]),
                  eq(assignments.donationId, donation.id),
                ),
              ),
            ),
        ),
      ),
    );

  const pickup = { lat: donation.pickupLat, lng: donation.pickupLng };
  const nearestFirst = free
    .map((v) => ({ userId: v.userId, km: haversineKm(pickup, v) }))
    .filter((v) => v.km <= MAX_ASSIGN_KM)
    .sort((a, b) => a.km - b.km || a.userId.localeCompare(b.userId));

  for (const volunteer of nearestFirst) {
    try {
      // A nested transaction, so a clash with a simultaneous assignment can be undone and the next volunteer tried.
      await tx.transaction(async (step) => {
        await step.insert(assignments).values({ donationId: donation.id, volunteerUserId: volunteer.userId });
        assertTransition("approved", "assigned");
        await step
          .update(donations)
          .set({ status: "assigned", updatedAt: new Date() })
          .where(eq(donations.id, donation.id));
      });
      return true;
    } catch (err) {
      // The database allows one job per volunteer and one volunteer per donation.
      if (isUniqueViolation(err)) continue;
      throw err;
    }
  }
  return false;
}

/**
 * Try to place every approved donation that has no volunteer yet, soonest expiry first.
 * Call this whenever a volunteer might have become free: they switched availability on,
 * delivered, or declined.
 */
export async function assignWaiting(tx: Tx): Promise<void> {
  const waiting = await tx
    .select()
    .from(donations)
    .where(and(eq(donations.status, "approved"), gt(donations.expiresAt, sql`now()`)))
    .orderBy(asc(donations.expiresAt), asc(donations.id))
    .limit(MAX_WAITING_TRIED)
    .for("update", { skipLocked: true });

  for (const donation of waiting) await tryAssign(tx, donation);
}
