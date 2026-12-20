import { and, asc, count, eq } from "drizzle-orm";
import { Router, type Response } from "express";
import { z } from "zod";
import { requireAuth, requireRole } from "../auth/middleware.js";
import { db } from "../db/client.js";
import { organizations, roleApplications, userRoles, users, volunteerProfiles } from "../db/schema.js";
import { isUniqueViolation } from "../db/errors.js";
import { Refusal, badRequest } from "../http.js";
import { notify, resolve } from "../notifications/notify.js";
import { ngoDetailsSchema, volunteerDetailsSchema } from "../applications/schemas.js";
import { listQuerySchema, rejectSchema } from "./schemas.js";

export const adminRouter = Router();

// Everything here is for logged-in admins only.
adminRouter.use(requireAuth, requireRole("admin"));

/** Applications still waiting for a decision, oldest first, one page at a time. */
adminRouter.get("/applications", async (req, res, next) => {
  try {
    const parsed = listQuerySchema.safeParse(req.query);
    if (!parsed.success) return badRequest(res, parsed.error);
    const { role, page, pageSize } = parsed.data;

    const conditions = [eq(roleApplications.status, "pending")];
    if (role) conditions.push(eq(roleApplications.role, role));
    const where = and(...conditions);

    const [totalRow] = await db.select({ total: count() }).from(roleApplications).where(where);

    const rows = await db
      .select({
        id: roleApplications.id,
        role: roleApplications.role,
        details: roleApplications.details,
        createdAt: roleApplications.createdAt,
        isChange: roleApplications.isChange,
        orgName: organizations.name,
        orgAddress: organizations.address,
        orgLat: organizations.lat,
        orgLng: organizations.lng,
        orgPhone: organizations.phone,
        volunteerPhone: volunteerProfiles.phone,
        applicantId: users.id,
        applicantName: users.name,
        applicantEmail: users.email,
      })
      .from(roleApplications)
      .innerJoin(users, eq(users.id, roleApplications.userId))
      // For a change request: what the person has now, to compare with what they ask for.
      .leftJoin(organizations, eq(organizations.ownerUserId, roleApplications.userId))
      .leftJoin(volunteerProfiles, eq(volunteerProfiles.userId, roleApplications.userId))
      .where(where)
      .orderBy(asc(roleApplications.createdAt), asc(roleApplications.id))
      .limit(pageSize)
      .offset((page - 1) * pageSize);

    res.json({
      total: totalRow?.total ?? 0,
      page,
      pageSize,
      applications: rows.map((row) => ({
        id: row.id,
        role: row.role,
        details: row.details,
        createdAt: row.createdAt.toISOString(),
        isChange: row.isChange,
        current: !row.isChange
          ? null
          : row.role === "ngo"
            ? { name: row.orgName, address: row.orgAddress, lat: row.orgLat, lng: row.orgLng, phone: row.orgPhone }
            : { phone: row.volunteerPhone },
        applicant: { id: row.applicantId, name: row.applicantName, email: row.applicantEmail },
      })),
    });
  } catch (err) {
    next(err);
  }
});

function applicationId(raw: unknown, res: Response): string | null {
  const parsed = z.uuid().safeParse(raw);
  if (!parsed.success) {
    res.status(404).json({ error: "Application not found" });
    return null;
  }
  return parsed.data;
}

/**
 * Approve: in one transaction, mark it approved, give the person the role and, for an NGO,
 * create its organization from the application's details. If anything fails, nothing is saved.
 */
adminRouter.post("/applications/:id/approve", async (req, res, next) => {
  try {
    const id = applicationId(req.params.id, res);
    if (!id) return;
    const adminId = req.user!.id;

    await db.transaction(async (tx) => {
      // Claim it. Only a pending application matches, so two admins cannot both decide.
      const [app] = await tx
        .update(roleApplications)
        .set({ status: "approved", reviewedBy: adminId, reviewedAt: new Date() })
        .where(and(eq(roleApplications.id, id), eq(roleApplications.status, "pending")))
        .returning();

      if (!app) {
        const [existing] = await tx.select({ id: roleApplications.id }).from(roleApplications).where(eq(roleApplications.id, id));
        throw new Refusal(existing ? 409 : 404, existing ? "This application was already decided." : "Application not found");
      }

      if (app.isChange) {
        // Someone who already has the role is changing their details: update them, nothing new to create.
        if (app.role === "ngo") {
          const details = ngoDetailsSchema.safeParse(app.details);
          if (!details.success) throw new Refusal(422, "This request is missing required details. Reject it instead.");
          const [updated] = await tx
            .update(organizations)
            .set({
              name: details.data.name,
              address: details.data.address,
              lat: details.data.lat,
              lng: details.data.lng,
              phone: details.data.phone,
              updatedAt: new Date(),
            })
            .where(eq(organizations.ownerUserId, app.userId))
            .returning({ id: organizations.id });
          if (!updated) throw new Refusal(409, "This person no longer has an organization. Reject it instead.");
        } else {
          const details = volunteerDetailsSchema.safeParse(app.details);
          if (!details.success) throw new Refusal(422, "This request is missing required details. Reject it instead.");
          const [updated] = await tx
            .update(volunteerProfiles)
            .set({ phone: details.data.phone, updatedAt: new Date() })
            .where(eq(volunteerProfiles.userId, app.userId))
            .returning({ id: volunteerProfiles.id });
          if (!updated) throw new Refusal(409, "This person no longer has a volunteer profile. Reject it instead.");
        }
        await resolve(tx, ["application_waiting"], app.id);
        await notify(tx, app.userId, {
          type: "application_decided",
          message: `Your change to your ${app.role === "ngo" ? "NGO details" : "phone number"} was approved.`,
          link: "/settings",
          refId: app.id,
        });
        return;
      }

      if (app.role === "ngo") {
        const details = ngoDetailsSchema.safeParse(app.details);
        if (!details.success) {
          throw new Refusal(422, "This application is missing required details, so it cannot be approved. Reject it instead.");
        }
        try {
          await tx.insert(organizations).values({
            ownerUserId: app.userId,
            name: details.data.name,
            address: details.data.address,
            lat: details.data.lat,
            lng: details.data.lng,
            phone: details.data.phone,
            registrationNumber: details.data.registrationNumber || null,
          });
        } catch (err) {
          if (isUniqueViolation(err)) throw new Refusal(409, "This person already has an organization.");
          throw err;
        }
      } else if (app.role === "volunteer") {
        const details = volunteerDetailsSchema.safeParse(app.details);
        if (!details.success) {
          throw new Refusal(422, "This application is missing required details, so it cannot be approved. Reject it instead.");
        }
        try {
          await tx.insert(volunteerProfiles).values({
            userId: app.userId,
            phone: details.data.phone,
            area: details.data.area,
            lat: details.data.lat,
            lng: details.data.lng,
            vehicle: details.data.vehicle,
            idNumber: details.data.idNumber || null,
          });
        } catch (err) {
          if (isUniqueViolation(err)) throw new Refusal(409, "This person already has a volunteer profile.");
          throw err;
        }
      }

      await tx
        .insert(userRoles)
        .values({ userId: app.userId, role: app.role, grantedBy: adminId })
        .onConflictDoNothing();

      // Settled: no admin needs to look at it any more, and the applicant is told.
      await resolve(tx, ["application_waiting"], app.id);
      await notify(tx, app.userId, {
        type: "application_decided",
        message:
          app.role === "ngo"
            ? "Your NGO application was approved. You can now request donations."
            : "Your volunteer application was approved. Switch availability on to get pickups.",
        link: app.role === "ngo" ? "/ngo" : "/volunteer",
        refId: app.id,
      });
    });

    res.json({ status: "approved" });
  } catch (err) {
    if (err instanceof Refusal) {
      res.status(err.status).json({ error: err.message });
      return;
    }
    if (isUniqueViolation(err)) {
      res.status(409).json({ error: "This person already has an organization." });
      return;
    }
    next(err);
  }
});

/** Reject: a reason is required, and the person can apply again later. */
adminRouter.post("/applications/:id/reject", async (req, res, next) => {
  try {
    const id = applicationId(req.params.id, res);
    if (!id) return;
    const parsed = rejectSchema.safeParse(req.body);
    if (!parsed.success) return badRequest(res, parsed.error);

    const [updated] = await db
      .update(roleApplications)
      .set({
        status: "rejected",
        reviewedBy: req.user!.id,
        reviewedAt: new Date(),
        rejectionReason: parsed.data.reason,
      })
      .where(and(eq(roleApplications.id, id), eq(roleApplications.status, "pending")))
      .returning({
        id: roleApplications.id,
        userId: roleApplications.userId,
        role: roleApplications.role,
        isChange: roleApplications.isChange,
      });

    if (updated) {
      await resolve(db, ["application_waiting"], updated.id);
      const subject = updated.role === "ngo" ? "NGO" : "volunteer";
      await notify(db, updated.userId, {
        type: "application_decided",
        message: (updated.isChange
          ? `Your change to your ${updated.role === "ngo" ? "NGO details" : "phone number"} was rejected: ${parsed.data.reason}`
          : `Your ${subject} application was rejected: ${parsed.data.reason}`
        ).slice(0, 300),
        link: updated.isChange ? "/settings" : updated.role === "ngo" ? "/ngo" : "/volunteer",
        refId: updated.id,
      });
    }
    if (!updated) {
      const [existing] = await db.select({ id: roleApplications.id }).from(roleApplications).where(eq(roleApplications.id, id));
      res.status(existing ? 409 : 404).json({ error: existing ? "This application was already decided." : "Application not found" });
      return;
    }
    res.json({ status: "rejected" });
  } catch (err) {
    next(err);
  }
});
