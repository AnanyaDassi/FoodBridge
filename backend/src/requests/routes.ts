import { and, asc, count, desc, eq, inArray, ne, notInArray, or, sql } from "drizzle-orm";
import { Router } from "express";
import { requireAuth, requireRole } from "../auth/middleware.js";
import { db } from "../db/client.js";
import {
  assignments,
  donationRequests,
  donations,
  organizations,
  users,
  volunteerProfiles,
} from "../db/schema.js";
import { tryAssign } from "../domain/assignment.js";
import { assertTransition } from "../domain/donationStatus.js";
import { isUniqueViolation } from "../db/errors.js";
import { Refusal, badRequest, pageQuerySchema } from "../http.js";
import { notify, resolve } from "../notifications/notify.js";
import { byDonationQuerySchema, createRequestSchema, idSchema } from "./schemas.js";

export const requestsRouter = Router();

requestsRouter.use(requireAuth);
const donorOnly = requireRole("donor");
const ngoOnly = requireRole("ngo");

async function myOrganization(userId: string) {
  const [org] = await db.select().from(organizations).where(eq(organizations.ownerUserId, userId));
  return org;
}

/** An NGO asks for a donation. The first request moves the donation from available to requested. */
requestsRouter.post("/", ngoOnly, async (req, res, next) => {
  try {
    const parsed = createRequestSchema.safeParse(req.body);
    if (!parsed.success) return badRequest(res, parsed.error);

    const org = await myOrganization(req.user!.id);
    if (!org) {
      res.status(409).json({ error: "No organization is linked to this account" });
      return;
    }

    const created = await db.transaction(async (tx) => {
      // Lock the donation so two requests (or a request and an approval) cannot cross.
      const [donation] = await tx
        .select()
        .from(donations)
        .where(eq(donations.id, parsed.data.donationId))
        .for("update");
      if (!donation) throw new Refusal(404, "Donation not found");
      if (
        (donation.status !== "available" && donation.status !== "requested") ||
        donation.expiresAt.getTime() <= Date.now()
      ) {
        throw new Refusal(409, "This donation is no longer available.");
      }

      let request;
      try {
        [request] = await tx
          .insert(donationRequests)
          .values({ donationId: donation.id, organizationId: org.id })
          .returning();
      } catch (err) {
        if (isUniqueViolation(err)) throw new Refusal(409, "You have already requested this donation.");
        throw err;
      }

      if (donation.status === "available") {
        assertTransition("available", "requested");
        await tx
          .update(donations)
          .set({ status: "requested", updatedAt: new Date() })
          .where(eq(donations.id, donation.id));
      }
      await notify(tx, donation.donorId, {
        type: "request_received",
        message: `${org.name} asked for ${donation.title}.`,
        link: "/donor",
        refId: request!.id,
      });
      return request!;
    });

    res.status(201).json({
      request: { id: created.id, status: created.status, createdAt: created.createdAt.toISOString() },
    });
  } catch (err) {
    if (err instanceof Refusal) {
      res.status(err.status).json({ error: err.message });
      return;
    }
    next(err);
  }
});

/**
 * The requests my organization still has going, newest first: waiting for the donor, or approved
 * and not yet delivered. Declined and finished ones are in the history.
 */
requestsRouter.get("/mine", ngoOnly, async (req, res, next) => {
  try {
    const org = await myOrganization(req.user!.id);
    if (!org) {
      res.json({ requests: [] });
      return;
    }
    const rows = await db
      .select({ request: donationRequests, donation: donations })
      .from(donationRequests)
      .innerJoin(donations, eq(donations.id, donationRequests.donationId))
      .where(
        and(
          eq(donationRequests.organizationId, org.id),
          or(
            eq(donationRequests.status, "pending"),
            and(
              eq(donationRequests.status, "approved"),
              notInArray(donations.status, ["delivered", "cancelled", "expired"]),
            ),
          ),
        ),
      )
      .orderBy(desc(donationRequests.createdAt));

    // The volunteer collecting each approved donation, if there is one yet.
    const approvedIds = rows.filter((r) => r.request.status === "approved").map((r) => r.donation.id);
    const volunteers = approvedIds.length
      ? await db
          .select({ donationId: assignments.donationId, name: users.name, phone: volunteerProfiles.phone })
          .from(assignments)
          .innerJoin(users, eq(users.id, assignments.volunteerUserId))
          .innerJoin(volunteerProfiles, eq(volunteerProfiles.userId, assignments.volunteerUserId))
          .where(and(inArray(assignments.donationId, approvedIds), inArray(assignments.status, ["accepted", "picked_up", "delivered"])))
      : [];

    res.json({
      requests: rows.map(({ request, donation }) => ({
        id: request.id,
        status: request.status,
        createdAt: request.createdAt.toISOString(),
        decidedAt: request.decidedAt?.toISOString() ?? null,
        volunteer: (() => {
          const v = volunteers.find((x) => x.donationId === donation.id);
          return v ? { name: v.name, phone: v.phone } : null;
        })(),
        donation: {
          id: donation.id,
          title: donation.title,
          category: donation.category,
          quantity: Number(donation.quantity),
          unit: donation.unit,
          expiresAt: donation.expiresAt.toISOString(),
          pickupAddress: donation.pickupAddress,
          status: donation.status,
        },
      })),
    });
  } catch (err) {
    next(err);
  }
});

/**
 * My organization's requests that are over, newest answer first, a page at a time: the ones the
 * donor turned down, and approved ones whose food was delivered (or the donation was cancelled or expired).
 */
requestsRouter.get("/history", ngoOnly, async (req, res, next) => {
  try {
    const query = pageQuerySchema.safeParse(req.query);
    if (!query.success) return badRequest(res, query.error);
    const { page, pageSize } = query.data;

    const org = await myOrganization(req.user!.id);
    if (!org) {
      res.json({ total: 0, page, pageSize, requests: [] });
      return;
    }

    const where = and(
      eq(donationRequests.organizationId, org.id),
      or(
        eq(donationRequests.status, "declined"),
        and(eq(donationRequests.status, "approved"), inArray(donations.status, ["delivered", "cancelled", "expired"])),
      ),
    );
    const [counted] = await db
      .select({ total: count() })
      .from(donationRequests)
      .innerJoin(donations, eq(donations.id, donationRequests.donationId))
      .where(where);

    const rows = await db
      .select({ request: donationRequests, donation: donations })
      .from(donationRequests)
      .innerJoin(donations, eq(donations.id, donationRequests.donationId))
      .where(where)
      .orderBy(desc(donationRequests.decidedAt), desc(donationRequests.id))
      .limit(pageSize)
      .offset((page - 1) * pageSize);

    const deliveredIds = rows.filter((r) => r.donation.status === "delivered").map((r) => r.donation.id);
    const deliveries = deliveredIds.length
      ? await db
          .select({ donationId: assignments.donationId, name: users.name, deliveredAt: assignments.deliveredAt })
          .from(assignments)
          .innerJoin(users, eq(users.id, assignments.volunteerUserId))
          .where(and(inArray(assignments.donationId, deliveredIds), eq(assignments.status, "delivered")))
      : [];

    res.json({
      total: counted?.total ?? 0,
      page,
      pageSize,
      requests: rows.map(({ request, donation }) => {
        const delivery = deliveries.find((d) => d.donationId === donation.id);
        return {
          id: request.id,
          status: request.status,
          createdAt: request.createdAt.toISOString(),
          decidedAt: request.decidedAt?.toISOString() ?? null,
          deliveredAt: delivery?.deliveredAt?.toISOString() ?? null,
          volunteer: delivery ? { name: delivery.name } : null,
          donation: {
            id: donation.id,
            title: donation.title,
            category: donation.category,
            quantity: Number(donation.quantity),
            unit: donation.unit,
            // The address is only for the NGO the donor chose.
            pickupAddress: request.status === "approved" ? donation.pickupAddress : null,
            status: donation.status,
          },
        };
      }),
    });
  } catch (err) {
    next(err);
  }
});

/** The NGOs asking for one of my donations, nearest to the pickup first, a page at a time. */
requestsRouter.get("/by-donation/:donationId", donorOnly, async (req, res, next) => {
  try {
    const query = byDonationQuerySchema.safeParse(req.query);
    if (!query.success) return badRequest(res, query.error);
    const { page, pageSize } = query.data;

    const id = idSchema.safeParse(req.params.donationId);
    const [donation] = id.success
      ? await db
          .select()
          .from(donations)
          .where(and(eq(donations.id, id.data), eq(donations.donorId, req.user!.id)))
      : [];
    if (!donation) {
      res.status(404).json({ error: "Donation not found" });
      return;
    }

    const distanceKm = sql<number>`2 * 6371 * asin(sqrt(least(1,
      power(sin(radians(${organizations.lat} - ${donation.pickupLat}::double precision) / 2), 2)
      + cos(radians(${donation.pickupLat}::double precision)) * cos(radians(${organizations.lat}))
        * power(sin(radians(${organizations.lng} - ${donation.pickupLng}::double precision) / 2), 2)
    )))`;

    // Declined requests are not shown: the donor has already answered them.
    const where = and(eq(donationRequests.donationId, donation.id), ne(donationRequests.status, "declined"));
    const [counted] = await db.select({ total: count() }).from(donationRequests).where(where);

    const rows = await db
      .select({ request: donationRequests, org: organizations, distanceKm })
      .from(donationRequests)
      .innerJoin(organizations, eq(organizations.id, donationRequests.organizationId))
      .where(where)
      .orderBy(asc(distanceKm), asc(donationRequests.createdAt), asc(donationRequests.id))
      .limit(pageSize)
      .offset((page - 1) * pageSize);

    res.json({
      total: counted?.total ?? 0,
      page,
      pageSize,
      requests: rows.map((r) => ({
        id: r.request.id,
        status: r.request.status,
        createdAt: r.request.createdAt.toISOString(),
        ngo: { name: r.org.name, address: r.org.address, phone: r.org.phone },
        distanceKm: Math.round(Number(r.distanceKm) * 10) / 10,
      })),
    });
  } catch (err) {
    next(err);
  }
});

/** The donor picks one NGO. Every other waiting request for that donation is declined. */
requestsRouter.post("/:id/approve", donorOnly, async (req, res, next) => {
  try {
    const id = idSchema.safeParse(req.params.id);
    if (!id.success) {
      res.status(404).json({ error: "Request not found" });
      return;
    }

    const assigned = await db.transaction(async (tx) => {
      const [found] = await tx
        .select({ request: donationRequests, donorId: donations.donorId })
        .from(donationRequests)
        .innerJoin(donations, eq(donations.id, donationRequests.donationId))
        .where(eq(donationRequests.id, id.data));
      // Someone else's donation looks the same as one that does not exist.
      if (!found || found.donorId !== req.user!.id) throw new Refusal(404, "Request not found");

      const [donation] = await tx
        .select()
        .from(donations)
        .where(eq(donations.id, found.request.donationId))
        .for("update");
      const [request] = await tx.select().from(donationRequests).where(eq(donationRequests.id, id.data));

      if (!donation || !request) throw new Refusal(404, "Request not found");
      if (request.status !== "pending" || donation.status !== "requested") {
        throw new Refusal(409, "This request can no longer be approved.");
      }
      if (donation.expiresAt.getTime() <= Date.now()) {
        throw new Refusal(409, "This donation has expired.");
      }
      assertTransition("requested", "approved");

      const now = new Date();
      await tx
        .update(donationRequests)
        .set({ status: "approved", decidedAt: now })
        .where(eq(donationRequests.id, request.id));
      await tx
        .update(donationRequests)
        .set({ status: "declined", decidedAt: now })
        .where(
          and(
            eq(donationRequests.donationId, donation.id),
            eq(donationRequests.status, "pending"),
            ne(donationRequests.id, request.id),
          ),
        );
      await tx.update(donations).set({ status: "approved", updatedAt: now }).where(eq(donations.id, donation.id));

      // The donor has answered every request for this donation; tell each NGO how it went.
      const all = await tx
        .select({ id: donationRequests.id, ownerUserId: organizations.ownerUserId })
        .from(donationRequests)
        .innerJoin(organizations, eq(organizations.id, donationRequests.organizationId))
        .where(eq(donationRequests.donationId, donation.id));
      await resolve(tx, ["request_received"], all.map((r) => r.id));
      await notify(tx, all.filter((r) => r.id === request.id).map((r) => r.ownerUserId), {
        type: "request_approved",
        message: `Your request for ${donation.title} was approved.`,
        link: "/ngo",
        refId: request.id,
      });
      await notify(tx, all.filter((r) => r.id !== request.id).map((r) => r.ownerUserId), {
        type: "request_declined",
        message: `Your request for ${donation.title} was not chosen.`,
        link: "/ngo",
        refId: donation.id,
      });

      // Approved food goes straight to the nearest free volunteer, if there is one.
      return tryAssign(tx, { ...donation, status: "approved" });
    });

    res.json({ status: "approved", volunteerAssigned: assigned });
  } catch (err) {
    if (err instanceof Refusal) {
      res.status(err.status).json({ error: err.message });
      return;
    }
    next(err);
  }
});

/**
 * The donor turns one NGO down. Other requests keep waiting.
 * If that was the last waiting request, the donation is open to requests again.
 */
requestsRouter.post("/:id/reject", donorOnly, async (req, res, next) => {
  try {
    const id = idSchema.safeParse(req.params.id);
    if (!id.success) {
      res.status(404).json({ error: "Request not found" });
      return;
    }

    const donationStatus = await db.transaction(async (tx) => {
      const [found] = await tx
        .select({ donationId: donationRequests.donationId, donorId: donations.donorId })
        .from(donationRequests)
        .innerJoin(donations, eq(donations.id, donationRequests.donationId))
        .where(eq(donationRequests.id, id.data));
      // Someone else's donation looks the same as one that does not exist.
      if (!found || found.donorId !== req.user!.id) throw new Refusal(404, "Request not found");

      const [donation] = await tx.select().from(donations).where(eq(donations.id, found.donationId)).for("update");
      const [request] = await tx.select().from(donationRequests).where(eq(donationRequests.id, id.data));
      if (!donation || !request) throw new Refusal(404, "Request not found");
      if (request.status !== "pending" || donation.status !== "requested") {
        throw new Refusal(409, "This request can no longer be rejected.");
      }

      const now = new Date();
      await tx
        .update(donationRequests)
        .set({ status: "declined", decidedAt: now })
        .where(eq(donationRequests.id, request.id));

      const [owner] = await tx
        .select({ ownerUserId: organizations.ownerUserId })
        .from(organizations)
        .where(eq(organizations.id, request.organizationId));
      await resolve(tx, ["request_received"], request.id);
      if (owner) {
        await notify(tx, owner.ownerUserId, {
          type: "request_declined",
          message: `Your request for ${donation.title} was declined.`,
          link: "/ngo",
          refId: donation.id,
        });
      }

      const [waiting] = await tx
        .select({ n: count() })
        .from(donationRequests)
        .where(and(eq(donationRequests.donationId, donation.id), eq(donationRequests.status, "pending")));
      if ((waiting?.n ?? 0) > 0) return donation.status;

      assertTransition("requested", "available");
      await tx.update(donations).set({ status: "available", updatedAt: now }).where(eq(donations.id, donation.id));
      return "available" as const;
    });

    res.json({ status: "declined", donationStatus });
  } catch (err) {
    if (err instanceof Refusal) {
      res.status(err.status).json({ error: err.message });
      return;
    }
    next(err);
  }
});
