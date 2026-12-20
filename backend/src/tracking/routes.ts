import { and, desc, eq, ne } from "drizzle-orm";
import { Router } from "express";
import { requireAuth } from "../auth/middleware.js";
import { db } from "../db/client.js";
import {
  assignments,
  donationRequests,
  donations,
  organizations,
  users,
  volunteerProfiles,
} from "../db/schema.js";
import { idSchema } from "../requests/schemas.js";

export const trackingRouter = Router();
trackingRouter.use(requireAuth);

/** Where a donation is in its journey, in words the browser turns into a heading. */
type Stage =
  | "waiting_for_ngo"
  | "waiting_for_volunteer"
  | "offered"
  | "going_to_pickup"
  | "on_the_way"
  | "delivered"
  | "cancelled"
  | "expired";

/**
 * Where one donation is and who is handling it. Only its donor and the NGO it was approved for
 * can open it; anyone else gets "not found". The volunteer is shown only after they accepted.
 */
trackingRouter.get("/:donationId", async (req, res, next) => {
  try {
    const id = idSchema.safeParse(req.params.donationId);
    if (!id.success) {
      res.status(404).json({ error: "Donation not found" });
      return;
    }
    const userId = req.user!.id;

    const [donation] = await db.select().from(donations).where(eq(donations.id, id.data));
    const [approved] = donation
      ? await db
          .select({ org: organizations })
          .from(donationRequests)
          .innerJoin(organizations, eq(organizations.id, donationRequests.organizationId))
          .where(
            and(
              eq(donationRequests.donationId, donation.id),
              eq(donationRequests.status, "approved"),
            ),
          )
      : [];

    const viewer = !donation
      ? null
      : donation.donorId === userId
        ? "donor"
        : approved?.org.ownerUserId === userId
          ? "ngo"
          : null;
    if (!donation || !viewer) {
      res.status(404).json({ error: "Donation not found" });
      return;
    }

    const [donor] = await db
      .select({ name: users.name })
      .from(users)
      .where(eq(users.id, donation.donorId));
    const [job] = await db
      .select({
        status: assignments.status,
        name: users.name,
        phone: volunteerProfiles.phone,
        vehicle: volunteerProfiles.vehicle,
        acceptedAt: assignments.acceptedAt,
        pickedUpAt: assignments.pickedUpAt,
        deliveredAt: assignments.deliveredAt,
      })
      .from(assignments)
      .innerJoin(users, eq(users.id, assignments.volunteerUserId))
      .innerJoin(volunteerProfiles, eq(volunteerProfiles.userId, assignments.volunteerUserId))
      .where(and(eq(assignments.donationId, donation.id), ne(assignments.status, "declined")))
      .orderBy(desc(assignments.createdAt))
      .limit(1);

    let stage: Stage;
    if (donation.status === "cancelled" || donation.status === "expired") stage = donation.status;
    else if (donation.status === "delivered" || job?.status === "delivered") stage = "delivered";
    else if (!approved) stage = "waiting_for_ngo";
    else if (job?.status === "picked_up") stage = "on_the_way";
    else if (job?.status === "accepted") stage = "going_to_pickup";
    else if (job?.status === "assigned") stage = "offered";
    else stage = "waiting_for_volunteer";

    // Where the food is: at the donor's until it is collected, then on the road, then at the NGO.
    const foodAt = stage === "on_the_way" ? "road" : stage === "delivered" ? "ngo" : "pickup";
    const accepted = job && job.status !== "assigned";

    res.json({
      viewer,
      stage,
      foodAt,
      donation: {
        id: donation.id,
        title: donation.title,
        category: donation.category,
        quantity: Number(donation.quantity),
        unit: donation.unit,
        expiresAt: donation.expiresAt.toISOString(),
        status: donation.status,
        pickupAddress: donation.pickupAddress,
        pickupLat: donation.pickupLat,
        pickupLng: donation.pickupLng,
      },
      donor: { name: donor?.name ?? "" },
      ngo: approved
        ? {
            name: approved.org.name,
            address: approved.org.address,
            phone: approved.org.phone,
            lat: approved.org.lat,
            lng: approved.org.lng,
          }
        : null,
      volunteer: accepted
        ? {
            name: job.name,
            phone: job.phone,
            vehicle: job.vehicle,
            acceptedAt: job.acceptedAt?.toISOString() ?? null,
            pickedUpAt: job.pickedUpAt?.toISOString() ?? null,
            deliveredAt: job.deliveredAt?.toISOString() ?? null,
          }
        : null,
    });
  } catch (err) {
    next(err);
  }
});
