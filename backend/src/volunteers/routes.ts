import { and, eq, inArray } from "drizzle-orm";
import { Router, type NextFunction, type Response } from "express";
import { z } from "zod";
import { requireAuth, requireRole } from "../auth/middleware.js";
import { haversineKm } from "../algorithms/haversine.js";
import { db } from "../db/client.js";
import { assignments, donationRequests, donations, organizations, users, volunteerProfiles } from "../db/schema.js";
import { assignWaiting, type Tx } from "../domain/assignment.js";
import { assertTransition } from "../domain/donationStatus.js";
import { Refusal, badRequest } from "../http.js";
import { notify, resolve } from "../notifications/notify.js";

export const volunteersRouter = Router();

// Only logged-in volunteers.
volunteersRouter.use(requireAuth, requireRole("volunteer"));

const availabilitySchema = z.object({ available: z.boolean("Choose on or off.") });
const idSchema = z.uuid();

type Executor = Tx | typeof db;

/** My profile, and the pickup I am working on right now (if any). */
async function loadHome(executor: Executor, userId: string) {
  const [profile] = await executor.select().from(volunteerProfiles).where(eq(volunteerProfiles.userId, userId));
  if (!profile) throw new Refusal(409, "No volunteer profile is linked to this account");

  const [job] = await executor
    .select({ assignment: assignments, donation: donations, donorName: users.name })
    .from(assignments)
    .innerJoin(donations, eq(donations.id, assignments.donationId))
    .innerJoin(users, eq(users.id, donations.donorId))
    .where(and(eq(assignments.volunteerUserId, userId), inArray(assignments.status, ["assigned", "picked_up"])));

  let current = null;
  if (job) {
    // The NGO the donor chose is where the food goes.
    const [ngo] = await executor
      .select({ name: organizations.name, address: organizations.address, phone: organizations.phone })
      .from(donationRequests)
      .innerJoin(organizations, eq(organizations.id, donationRequests.organizationId))
      .where(and(eq(donationRequests.donationId, job.donation.id), eq(donationRequests.status, "approved")));

    const { assignment, donation } = job;
    current = {
      id: assignment.id,
      status: assignment.status,
      assignedAt: assignment.createdAt.toISOString(),
      pickedUpAt: assignment.pickedUpAt?.toISOString() ?? null,
      distanceKm:
        Math.round(haversineKm({ lat: donation.pickupLat, lng: donation.pickupLng }, profile) * 10) / 10,
      donation: {
        id: donation.id,
        title: donation.title,
        notes: donation.notes,
        category: donation.category,
        quantity: Number(donation.quantity),
        unit: donation.unit,
        expiresAt: donation.expiresAt.toISOString(),
        pickupAddress: donation.pickupAddress,
        status: donation.status,
      },
      donor: { name: job.donorName },
      ngo: ngo ?? null,
    };
  }

  return {
    profile: { available: profile.available, area: profile.area, vehicle: profile.vehicle, phone: profile.phone },
    current,
  };
}

/** Sends the Refusal's status and message, or passes any other error on. */
function fail(err: unknown, res: Response, next: NextFunction) {
  if (err instanceof Refusal) {
    res.status(err.status).json({ error: err.message });
    return;
  }
  next(err);
}

volunteersRouter.get("/me", async (req, res, next) => {
  try {
    res.json(await loadHome(db, req.user!.id));
  } catch (err) {
    fail(err, res, next);
  }
});

/** Switch "I'm available" on or off. Turning it on may hand over a pickup that was waiting. */
volunteersRouter.put("/availability", async (req, res, next) => {
  try {
    const parsed = availabilitySchema.safeParse(req.body);
    if (!parsed.success) return badRequest(res, parsed.error);

    const home = await db.transaction(async (tx) => {
      const updated = await tx
        .update(volunteerProfiles)
        .set({ available: parsed.data.available, updatedAt: new Date() })
        .where(eq(volunteerProfiles.userId, req.user!.id))
        .returning({ id: volunteerProfiles.id });
      if (updated.length === 0) throw new Refusal(409, "No volunteer profile is linked to this account");

      if (parsed.data.available) await assignWaiting(tx);
      return loadHome(tx, req.user!.id);
    });
    res.json(home);
  } catch (err) {
    fail(err, res, next);
  }
});

/** The owner login of the NGO the donor chose for a donation. */
async function chosenNgoOwner(tx: Tx, donationId: string): Promise<string | undefined> {
  const [row] = await tx
    .select({ ownerUserId: organizations.ownerUserId })
    .from(donationRequests)
    .innerJoin(organizations, eq(organizations.id, donationRequests.organizationId))
    .where(and(eq(donationRequests.donationId, donationId), eq(donationRequests.status, "approved")));
  return row?.ownerUserId;
}

type Step = "picked-up" | "delivered" | "decline";

/**
 * One step of my pickup. Locks the donation, checks it is my job and in the right state,
 * does the step, and returns my updated page.
 */
async function step(userId: string, assignmentId: string, action: Step) {
  const id = idSchema.safeParse(assignmentId);
  if (!id.success) throw new Refusal(404, "Pickup not found");

  return db.transaction(async (tx) => {
    const [found] = await tx.select().from(assignments).where(eq(assignments.id, id.data));
    // Someone else's pickup looks the same as one that does not exist.
    if (!found || found.volunteerUserId !== userId) throw new Refusal(404, "Pickup not found");

    const [donation] = await tx.select().from(donations).where(eq(donations.id, found.donationId)).for("update");
    const [assignment] = await tx.select().from(assignments).where(eq(assignments.id, found.id));
    if (!donation || !assignment) throw new Refusal(404, "Pickup not found");

    const now = new Date();
    if (action === "picked-up") {
      if (assignment.status !== "assigned" || donation.status !== "assigned") {
        throw new Refusal(409, "This pickup cannot be marked as picked up.");
      }
      // Food past its expiry must not be collected.
      if (donation.expiresAt.getTime() <= now.getTime()) throw new Refusal(409, "This donation has expired.");
      assertTransition("assigned", "picked_up");
      await tx.update(assignments).set({ status: "picked_up", pickedUpAt: now }).where(eq(assignments.id, assignment.id));
      await tx.update(donations).set({ status: "picked_up", updatedAt: now }).where(eq(donations.id, donation.id));
      // "A volunteer is coming" is old news now; the volunteer has the food.
      await resolve(tx, ["pickup_assigned", "volunteer_assigned", "volunteer_assigned_ngo"], assignment.id);
      await notify(tx, donation.donorId, {
        type: "picked_up",
        message: `${donation.title} has been picked up.`,
        link: "/donor",
        refId: assignment.id,
      });
      const ngoOwner = await chosenNgoOwner(tx, donation.id);
      if (ngoOwner) {
        await notify(tx, ngoOwner, {
          type: "picked_up",
          message: `${donation.title} is on its way to you.`,
          link: "/ngo",
          refId: assignment.id,
        });
      }
    } else if (action === "delivered") {
      if (assignment.status !== "picked_up" || donation.status !== "picked_up") {
        throw new Refusal(409, "Mark it as picked up first.");
      }
      assertTransition("picked_up", "delivered");
      await tx.update(assignments).set({ status: "delivered", deliveredAt: now }).where(eq(assignments.id, assignment.id));
      await tx.update(donations).set({ status: "delivered", updatedAt: now }).where(eq(donations.id, donation.id));
      await resolve(tx, ["picked_up"], assignment.id);
      const ngoOwner = await chosenNgoOwner(tx, donation.id);
      await notify(tx, donation.donorId, {
        type: "delivered",
        message: `${donation.title} was delivered.`,
        link: "/donor",
        refId: assignment.id,
      });
      if (ngoOwner) {
        await notify(tx, ngoOwner, {
          type: "delivered",
          message: `${donation.title} was delivered to you.`,
          link: "/ngo",
          refId: assignment.id,
        });
      }
      await assignWaiting(tx); // I am free again
    } else {
      // Declining is only possible before the food is collected.
      if (assignment.status !== "assigned" || donation.status !== "assigned") {
        throw new Refusal(409, "This pickup can no longer be declined.");
      }
      assertTransition("assigned", "approved");
      await tx.update(assignments).set({ status: "declined", declinedAt: now }).where(eq(assignments.id, assignment.id));
      await tx.update(donations).set({ status: "approved", updatedAt: now }).where(eq(donations.id, donation.id));
      // The donor and NGO were told this volunteer was coming; they are not any more.
      await resolve(tx, ["volunteer_assigned", "volunteer_assigned_ngo", "pickup_assigned"], assignment.id);
      await assignWaiting(tx); // offer it to the next volunteer
    }
    return loadHome(tx, userId);
  });
}

for (const [path, action] of [
  ["picked-up", "picked-up"],
  ["delivered", "delivered"],
  ["decline", "decline"],
] as const) {
  volunteersRouter.post(`/assignments/:id/${path}`, async (req, res, next) => {
    try {
      res.json(await step(req.user!.id, String(req.params.id), action));
    } catch (err) {
      fail(err, res, next);
    }
  });
}
