import { eq } from "drizzle-orm";
import { Router } from "express";
import { requireAuth, requireRole } from "../auth/middleware.js";
import { db } from "../db/client.js";
import { organizations } from "../db/schema.js";
import { ngoDetailsSchema } from "../applications/schemas.js";
import { badRequest } from "../http.js";
import { pendingChange, requestChange, withdrawChange } from "../applications/changes.js";

export const organizationsRouter = Router();

// Only logged-in NGOs.
organizationsRouter.use(requireAuth, requireRole("ngo"));

function toJson(org: typeof organizations.$inferSelect) {
  return {
    id: org.id,
    name: org.name,
    address: org.address,
    lat: org.lat,
    lng: org.lng,
    phone: org.phone,
    registrationNumber: org.registrationNumber,
  };
}

/** The name, address, location and phone an admin has not approved yet, or null. */
async function waitingChange(userId: string) {
  const waiting = await pendingChange(db, userId, "ngo");
  if (!waiting) return null;
  const parsed = ngoDetailsSchema.safeParse(waiting.details);
  if (!parsed.success) return null;
  const { name, address, lat, lng, phone } = parsed.data;
  return { name, address, lat, lng, phone, createdAt: waiting.createdAt.toISOString() };
}

/** The organization this NGO login belongs to, and any change still waiting for an admin. */
organizationsRouter.get("/mine", async (req, res, next) => {
  try {
    const [org] = await db.select().from(organizations).where(eq(organizations.ownerUserId, req.user!.id));
    if (!org) {
      res.status(404).json({ error: "No organization is linked to this account" });
      return;
    }
    res.json({ organization: toJson(org), pendingChange: await waitingChange(req.user!.id) });
  } catch (err) {
    next(err);
  }
});

/**
 * Change my organization's details.
 * The registration number changes at once. A new name, address, location or phone is only a
 * request: the current ones stay in use until an admin approves.
 */
organizationsRouter.put("/mine", async (req, res, next) => {
  try {
    const parsed = ngoDetailsSchema.safeParse(req.body);
    if (!parsed.success) return badRequest(res, parsed.error);
    const d = parsed.data;
    const userId = req.user!.id;

    const org = await db.transaction(async (tx) => {
      const [current] = await tx.select().from(organizations).where(eq(organizations.ownerUserId, userId)).for("update");
      if (!current) return null;

      const [updated] = await tx
        .update(organizations)
        .set({ registrationNumber: d.registrationNumber ?? null, updatedAt: new Date() })
        .where(eq(organizations.id, current.id))
        .returning();

      const needsApproval =
        d.name !== current.name ||
        d.address !== current.address ||
        d.lat !== current.lat ||
        d.lng !== current.lng ||
        d.phone !== current.phone;
      if (needsApproval) await requestChange(tx, userId, "ngo", d);
      else await withdrawChange(tx, userId, "ngo");
      return updated!;
    });
    if (!org) {
      res.status(404).json({ error: "No organization is linked to this account" });
      return;
    }
    res.json({ organization: toJson(org), pendingChange: await waitingChange(userId) });
  } catch (err) {
    next(err);
  }
});
