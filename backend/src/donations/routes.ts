import { and, asc, count, desc, eq, gt, inArray, lte, notInArray, sql } from "drizzle-orm";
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
import { ACTIVE_STATUSES } from "../domain/donationStatus.js";
import { badRequest, pageQuerySchema } from "../http.js";
import { availableQuerySchema, createDonationSchema } from "./schemas.js";

export const donationsRouter = Router();

// Everyone here is logged in. Donors manage their donations; NGOs browse what is available.
donationsRouter.use(requireAuth);
const donorOnly = requireRole("donor");
const ngoOnly = requireRole("ngo");

/** The shape we send to the browser. Numbers as numbers, dates as ISO text. */
function toJson(row: typeof donations.$inferSelect) {
  return {
    id: row.id,
    title: row.title,
    notes: row.notes,
    category: row.category,
    quantity: Number(row.quantity), // the database returns numeric as text
    unit: row.unit,
    expiresAt: row.expiresAt.toISOString(),
    pickupAddress: row.pickupAddress,
    pickupLat: row.pickupLat,
    pickupLng: row.pickupLng,
    status: row.status,
    createdAt: row.createdAt.toISOString(),
  };
}

donationsRouter.post("/", donorOnly, async (req, res, next) => {
  try {
    const parsed = createDonationSchema.safeParse(req.body);
    if (!parsed.success) return badRequest(res, parsed.error);
    const input = parsed.data;

    const [created] = await db
      .insert(donations)
      .values({
        donorId: req.user!.id, // from the login cookie, never from the request body
        title: input.title,
        notes: input.notes,
        category: input.category,
        quantity: String(Math.round(input.quantity * 100) / 100),
        unit: input.unit,
        expiresAt: input.expiresAt,
        pickupAddress: input.pickupAddress,
        pickupLat: input.pickupLat,
        pickupLng: input.pickupLng,
      })
      .returning();
    res.status(201).json({ donation: toJson(created!) });
  } catch (err) {
    next(err);
  }
});

/** My finished donations (delivered, cancelled or expired), newest first, a page at a time. */
donationsRouter.get("/history", donorOnly, async (req, res, next) => {
  try {
    const query = pageQuerySchema.safeParse(req.query);
    if (!query.success) return badRequest(res, query.error);
    const { page, pageSize } = query.data;

    const where = and(eq(donations.donorId, req.user!.id), notInArray(donations.status, [...ACTIVE_STATUSES]));
    const [counted] = await db.select({ total: count() }).from(donations).where(where);
    const rows = await db
      .select()
      .from(donations)
      .where(where)
      .orderBy(desc(donations.updatedAt), desc(donations.id))
      .limit(pageSize)
      .offset((page - 1) * pageSize);

    const ids = rows.map((r) => r.id);
    const ngos = ids.length
      ? await db
          .select({ donationId: donationRequests.donationId, name: organizations.name })
          .from(donationRequests)
          .innerJoin(organizations, eq(organizations.id, donationRequests.organizationId))
          .where(and(inArray(donationRequests.donationId, ids), eq(donationRequests.status, "approved")))
      : [];
    const deliveries = ids.length
      ? await db
          .select({ donationId: assignments.donationId, name: users.name, deliveredAt: assignments.deliveredAt })
          .from(assignments)
          .innerJoin(users, eq(users.id, assignments.volunteerUserId))
          .where(and(inArray(assignments.donationId, ids), eq(assignments.status, "delivered")))
      : [];

    res.json({
      total: counted?.total ?? 0,
      page,
      pageSize,
      donations: rows.map((row) => {
        const ngo = ngos.find((n) => n.donationId === row.id);
        const delivery = deliveries.find((d) => d.donationId === row.id);
        return {
          ...toJson(row),
          approvedNgo: ngo ? { name: ngo.name } : null,
          volunteer: delivery ? { name: delivery.name } : null,
          finishedAt: (delivery?.deliveredAt ?? row.updatedAt).toISOString(),
        };
      }),
    });
  } catch (err) {
    next(err);
  }
});

/** My donations that are not finished yet, soonest expiry first, with who has asked for them. */
donationsRouter.get("/mine", donorOnly, async (req, res, next) => {
  try {
    const rows = await db
      .select()
      .from(donations)
      .where(and(eq(donations.donorId, req.user!.id), inArray(donations.status, [...ACTIVE_STATUSES])))
      .orderBy(asc(donations.expiresAt));

    const asks = rows.length
      ? await db
          .select({
            donationId: donationRequests.donationId,
            status: donationRequests.status,
            name: organizations.name,
            phone: organizations.phone,
          })
          .from(donationRequests)
          .innerJoin(organizations, eq(organizations.id, donationRequests.organizationId))
          .where(
            and(
              inArray(
                donationRequests.donationId,
                rows.map((r) => r.id),
              ),
              inArray(donationRequests.status, ["pending", "approved"]),
            ),
          )
      : [];

    // The volunteer on each donation that has one in progress.
    const volunteers = rows.length
      ? await db
          .select({ donationId: assignments.donationId, name: users.name, phone: volunteerProfiles.phone })
          .from(assignments)
          .innerJoin(users, eq(users.id, assignments.volunteerUserId))
          .innerJoin(volunteerProfiles, eq(volunteerProfiles.userId, assignments.volunteerUserId))
          .where(
            and(
              inArray(
                assignments.donationId,
                rows.map((r) => r.id),
              ),
              inArray(assignments.status, ["assigned", "picked_up"]),
            ),
          )
      : [];

    res.json({
      donations: rows.map((row) => {
        const mine = asks.filter((a) => a.donationId === row.id);
        const volunteer = volunteers.find((v) => v.donationId === row.id);
        const approved = mine.find((a) => a.status === "approved");
        return {
          ...toJson(row),
          pendingRequests: mine.filter((a) => a.status === "pending").length,
          // Once the donor has chosen, who is coming for the food.
          approvedNgo: approved ? { name: approved.name, phone: approved.phone } : null,
          // Who is collecting it, once a volunteer has been given the pickup.
          volunteer: volunteer ? { name: volunteer.name, phone: volunteer.phone } : null,
        };
      }),
    });
  } catch (err) {
    next(err);
  }
});

/**
 * Donations an NGO can still ask for, a page at a time. Nearest first (by the distance
 * shown, to 0.1 km), then the one that expires soonest.
 */
donationsRouter.get("/available", ngoOnly, async (req, res, next) => {
  try {
    const query = availableQuerySchema.safeParse(req.query);
    if (!query.success) return badRequest(res, query.error);
    const { category, maxKm, maxHours, page, pageSize } = query.data;

    const [org] = await db.select().from(organizations).where(eq(organizations.ownerUserId, req.user!.id));
    if (!org) {
      res.status(409).json({ error: "No organization is linked to this account" });
      return;
    }

    // Straight-line distance in km between the pickup point and the organization (haversine).
    const distanceKm = sql<number>`2 * 6371 * asin(sqrt(least(1,
      power(sin(radians(${donations.pickupLat} - ${org.lat}::double precision) / 2), 2)
      + cos(radians(${org.lat}::double precision)) * cos(radians(${donations.pickupLat}))
        * power(sin(radians(${donations.pickupLng} - ${org.lng}::double precision) / 2), 2)
    )))`;
    const shownKm = sql`round((${distanceKm})::numeric, 1)`;

    const where = and(
      inArray(donations.status, ["available", "requested"]),
      gt(donations.expiresAt, sql`now()`),
      category ? eq(donations.category, category) : undefined,
      maxKm !== undefined ? sql`${shownKm} <= ${maxKm}` : undefined,
      maxHours !== undefined ? lte(donations.expiresAt, new Date(Date.now() + maxHours * 3600_000)) : undefined,
    );

    const [counted] = await db.select({ total: count() }).from(donations).where(where);
    const total = counted?.total ?? 0;

    const rows = await db
      .select({
        donation: donations,
        distanceKm: shownKm,
        myRequest: donationRequests.status,
      })
      .from(donations)
      .leftJoin(
        donationRequests,
        and(eq(donationRequests.donationId, donations.id), eq(donationRequests.organizationId, org.id)),
      )
      .where(where)
      .orderBy(asc(shownKm), asc(donations.expiresAt), asc(donations.id))
      .limit(pageSize)
      .offset((page - 1) * pageSize);

    res.json({
      total,
      page,
      pageSize,
      donations: rows.map((r) => ({
        ...toJson(r.donation),
        distanceKm: Number(r.distanceKm),
        myRequest: r.myRequest,
      })),
    });
  } catch (err) {
    next(err);
  }
});
