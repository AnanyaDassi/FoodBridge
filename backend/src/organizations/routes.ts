import { eq } from "drizzle-orm";
import { Router } from "express";
import { requireAuth, requireRole } from "../auth/middleware.js";
import { db } from "../db/client.js";
import { organizations } from "../db/schema.js";

export const organizationsRouter = Router();

// Only logged-in NGOs.
organizationsRouter.use(requireAuth, requireRole("ngo"));

/** The organization this NGO login belongs to. */
organizationsRouter.get("/mine", async (req, res, next) => {
  try {
    const [org] = await db.select().from(organizations).where(eq(organizations.ownerUserId, req.user!.id));
    if (!org) {
      res.status(404).json({ error: "No organization is linked to this account" });
      return;
    }
    res.json({
      organization: {
        id: org.id,
        name: org.name,
        address: org.address,
        lat: org.lat,
        lng: org.lng,
        phone: org.phone,
        registrationNumber: org.registrationNumber,
      },
    });
  } catch (err) {
    next(err);
  }
});
