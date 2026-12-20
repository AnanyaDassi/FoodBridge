import { and, asc, eq, inArray } from "drizzle-orm";
import { Router } from "express";
import { requireAuth, requireRole } from "../auth/middleware.js";
import { db } from "../db/client.js";
import { donations } from "../db/schema.js";
import { ACTIVE_STATUSES } from "../domain/donationStatus.js";
import { badRequest } from "../http.js";
import { createDonationSchema } from "./schemas.js";

export const donationsRouter = Router();

// Everything here is for logged-in donors only.
donationsRouter.use(requireAuth, requireRole("donor"));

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

donationsRouter.post("/", async (req, res, next) => {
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

/** My donations that are not finished yet, soonest expiry first. */
donationsRouter.get("/mine", async (req, res, next) => {
  try {
    const rows = await db
      .select()
      .from(donations)
      .where(and(eq(donations.donorId, req.user!.id), inArray(donations.status, [...ACTIVE_STATUSES])))
      .orderBy(asc(donations.expiresAt));
    res.json({ donations: rows.map(toJson) });
  } catch (err) {
    next(err);
  }
});
