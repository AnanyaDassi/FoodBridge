import { and, count, desc, eq, inArray, sql } from "drizzle-orm";
import { Router, type NextFunction, type Response } from "express";
import { z } from "zod";
import { requireAuth, requireRole } from "../auth/middleware.js";
import { haversineKm } from "../algorithms/haversine.js";
import { db } from "../db/client.js";
import { assignments, donationRequests, donations, organizations, users, volunteerProfiles } from "../db/schema.js";
import { assignWaiting, type Tx } from "../domain/assignment.js";
import { assertTransition } from "../domain/donationStatus.js";
import { pendingChange, requestChange, withdrawChange } from "../applications/changes.js";
import { volunteerDetailsSchema } from "../applications/schemas.js";
import { Refusal, badRequest, pageQuerySchema } from "../http.js";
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
    .where(and(eq(assignments.volunteerUserId, userId), inArray(assignments.status, ["assigned", "accepted", "picked_up"])));

  let current = null;
  if (job) {
    // The NGO the donor chose is where the food goes.
    const [ngo] = await executor
      .select({
        name: organizations.name,
        address: organizations.address,
        phone: organizations.phone,
        lat: organizations.lat,
        lng: organizations.lng,
      })
      .from(donationRequests)
      .innerJoin(organizations, eq(organizations.id, donationRequests.organizationId))
      .where(and(eq(donationRequests.donationId, job.donation.id), eq(donationRequests.status, "approved")));

    const { assignment, donation } = job;
    current = {
      id: assignment.id,
      status: assignment.status,
      assignedAt: assignment.createdAt.toISOString(),
      acceptedAt: assignment.acceptedAt?.toISOString() ?? null,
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
      ngo: ngo ? { name: ngo.name, address: ngo.address, phone: ngo.phone } : null,
      // Where to go. Only once the volunteer has said yes: an offer shows the distance, not the map.
      route:
        assignment.status === "assigned"
          ? null
          : {
              pickup: { lat: donation.pickupLat, lng: donation.pickupLng },
              ngo: ngo ? { lat: ngo.lat, lng: ngo.lng } : null,
            },
    };
  }

  return {
    profile: {
      available: profile.available,
      area: profile.area,
      vehicle: profile.vehicle,
      phone: profile.phone,
      // Home: used as the starting point when the phone will not say where the volunteer is.
      lat: profile.lat,
      lng: profile.lng,
    },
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

function profileJson(p: typeof volunteerProfiles.$inferSelect) {
  return { phone: p.phone, area: p.area, lat: p.lat, lng: p.lng, vehicle: p.vehicle, idNumber: p.idNumber };
}

/** The phone number an admin has not approved yet, or null. */
async function waitingChange(userId: string) {
  const waiting = await pendingChange(db, userId, "volunteer");
  if (!waiting) return null;
  const parsed = volunteerDetailsSchema.safeParse(waiting.details);
  if (!parsed.success) return null;
  return { phone: parsed.data.phone, createdAt: waiting.createdAt.toISOString() };
}

/** All the details I gave, and any change still waiting for an admin, for the settings page. */
volunteersRouter.get("/profile", async (req, res, next) => {
  try {
    const [profile] = await db.select().from(volunteerProfiles).where(eq(volunteerProfiles.userId, req.user!.id));
    if (!profile) throw new Refusal(409, "No volunteer profile is linked to this account");
    res.json({ profile: profileJson(profile), pendingChange: await waitingChange(req.user!.id) });
  } catch (err) {
    fail(err, res, next);
  }
});

/**
 * Change my details. Everything changes at once except the phone number: a new one is only a
 * request, and the current one stays in use until an admin approves. Availability is not touched.
 */
volunteersRouter.put("/profile", async (req, res, next) => {
  try {
    const parsed = volunteerDetailsSchema.safeParse(req.body);
    if (!parsed.success) return badRequest(res, parsed.error);
    const d = parsed.data;
    const userId = req.user!.id;

    const profile = await db.transaction(async (tx) => {
      const [current] = await tx.select().from(volunteerProfiles).where(eq(volunteerProfiles.userId, userId)).for("update");
      if (!current) throw new Refusal(409, "No volunteer profile is linked to this account");

      const [updated] = await tx
        .update(volunteerProfiles)
        .set({
          area: d.area,
          lat: d.lat,
          lng: d.lng,
          vehicle: d.vehicle,
          idNumber: d.idNumber ?? null,
          updatedAt: new Date(),
        })
        .where(eq(volunteerProfiles.id, current.id))
        .returning();

      if (d.phone !== current.phone) await requestChange(tx, userId, "volunteer", d);
      else await withdrawChange(tx, userId, "volunteer");
      return updated!;
    });
    res.json({ profile: profileJson(profile), pendingChange: await waitingChange(userId) });
  } catch (err) {
    fail(err, res, next);
  }
});

/** Pickups I finished or declined, newest first, a page at a time. */
volunteersRouter.get("/history", async (req, res, next) => {
  try {
    const query = pageQuerySchema.safeParse(req.query);
    if (!query.success) return badRequest(res, query.error);
    const { page, pageSize } = query.data;

    const where = and(eq(assignments.volunteerUserId, req.user!.id), inArray(assignments.status, ["delivered", "declined"]));
    const [counted] = await db.select({ total: count() }).from(assignments).where(where);

    const rows = await db
      .select({ assignment: assignments, donation: donations, donorName: users.name })
      .from(assignments)
      .innerJoin(donations, eq(donations.id, assignments.donationId))
      .innerJoin(users, eq(users.id, donations.donorId))
      .where(where)
      .orderBy(desc(sql`coalesce(${assignments.deliveredAt}, ${assignments.declinedAt})`), desc(assignments.id))
      .limit(pageSize)
      .offset((page - 1) * pageSize);

    const ids = rows.map((r) => r.donation.id);
    const ngos = ids.length
      ? await db
          .select({ donationId: donationRequests.donationId, name: organizations.name })
          .from(donationRequests)
          .innerJoin(organizations, eq(organizations.id, donationRequests.organizationId))
          .where(and(inArray(donationRequests.donationId, ids), eq(donationRequests.status, "approved")))
      : [];

    res.json({
      total: counted?.total ?? 0,
      page,
      pageSize,
      pickups: rows.map(({ assignment, donation, donorName }) => ({
        id: assignment.id,
        status: assignment.status,
        assignedAt: assignment.createdAt.toISOString(),
        finishedAt: (assignment.deliveredAt ?? assignment.declinedAt)!.toISOString(),
        donation: {
          id: donation.id,
          title: donation.title,
          category: donation.category,
          quantity: Number(donation.quantity),
          unit: donation.unit,
          pickupAddress: donation.pickupAddress,
        },
        donor: { name: donorName },
        ngo: ngos.find((n) => n.donationId === donation.id) ?? null,
      })),
    });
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

type Step = "accept" | "picked-up" | "delivered" | "decline";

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
    if (action === "accept") {
      if (assignment.status !== "assigned" || donation.status !== "assigned") {
        throw new Refusal(409, "This pickup can no longer be accepted.");
      }
      // Food past its expiry must not be collected.
      if (donation.expiresAt.getTime() <= now.getTime()) throw new Refusal(409, "This donation has expired.");
      await tx.update(assignments).set({ status: "accepted", acceptedAt: now }).where(eq(assignments.id, assignment.id));
      // The volunteer's own offer is answered. The donor and the NGO now hear who is coming.
      await resolve(tx, ["pickup_assigned"], assignment.id);
      const [me] = await tx.select({ name: users.name }).from(users).where(eq(users.id, userId));
      const who = me?.name ?? "A volunteer";
      await notify(tx, donation.donorId, {
        type: "volunteer_assigned",
        message: `${who} will pick up ${donation.title}.`,
        link: "/donor",
        refId: assignment.id,
      });
      const ngoOwner = await chosenNgoOwner(tx, donation.id);
      if (ngoOwner) {
        await notify(tx, ngoOwner, {
          type: "volunteer_assigned_ngo",
          message: `${who} is collecting ${donation.title} for you.`,
          link: "/ngo",
          refId: assignment.id,
        });
      }
    } else if (action === "picked-up") {
      if (assignment.status !== "accepted" || donation.status !== "assigned") {
        throw new Refusal(409, assignment.status === "assigned" ? "Accept the pickup first." : "This pickup cannot be marked as picked up.");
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
      if ((assignment.status !== "assigned" && assignment.status !== "accepted") || donation.status !== "assigned") {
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
  ["accept", "accept"],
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
