import { desc, and, eq } from "drizzle-orm";
import { Router, type NextFunction, type Request, type Response } from "express";
import type { z } from "zod";
import { requireAuth } from "../auth/middleware.js";
import { db } from "../db/client.js";
import { roleApplications, users } from "../db/schema.js";
import { adminIds, notify } from "../notifications/notify.js";
import { isUniqueViolation } from "../db/errors.js";
import { badRequest } from "../http.js";
import { ngoDetailsSchema, roleQuerySchema, volunteerDetailsSchema } from "./schemas.js";

export const applicationsRouter = Router();

// Any logged-in person can apply and see their own applications.
applicationsRouter.use(requireAuth);

/** What the applicant is allowed to see about their own application. */
function toJson(row: typeof roleApplications.$inferSelect) {
  return {
    id: row.id,
    role: row.role,
    status: row.status,
    details: row.details,
    createdAt: row.createdAt.toISOString(),
    reviewedAt: row.reviewedAt?.toISOString() ?? null,
    rejectionReason: row.rejectionReason,
  };
}

/** Apply for a role that needs approval. An admin decides later. */
function applyFor(role: "ngo" | "volunteer", schema: z.ZodType, alreadyMessage: string) {
  return async (req: Request, res: Response, next: NextFunction) => {
    try {
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) return badRequest(res, parsed.error);

      if (req.user!.roles.includes(role)) {
        res.status(409).json({ error: alreadyMessage });
        return;
      }

      try {
        const created = await db.transaction(async (tx) => {
          const [row] = await tx
            .insert(roleApplications)
            .values({ userId: req.user!.id, role, details: parsed.data })
            .returning();
          const [me] = await tx.select({ name: users.name }).from(users).where(eq(users.id, req.user!.id));
          await notify(tx, await adminIds(tx), {
            type: "application_waiting",
            message: `${me?.name ?? "Someone"} applied to be ${role === "ngo" ? "an NGO" : "a volunteer"}.`,
            link: "/admin",
            refId: row!.id,
          });
          return row!;
        });
        res.status(201).json({ application: toJson(created) });
      } catch (err) {
        // The database allows only one waiting application per person and role.
        if (isUniqueViolation(err)) {
          res.status(409).json({ error: "You already have an application waiting for approval." });
          return;
        }
        throw err;
      }
    } catch (err) {
      next(err);
    }
  };
}

applicationsRouter.post("/ngo", applyFor("ngo", ngoDetailsSchema, "Your account is already an NGO."));
applicationsRouter.post(
  "/volunteer",
  applyFor("volunteer", volunteerDetailsSchema, "Your account is already a volunteer."),
);

/** My most recent application for a role, or null if I never applied. */
applicationsRouter.get("/mine", async (req, res, next) => {
  try {
    const parsed = roleQuerySchema.safeParse(req.query);
    if (!parsed.success) return badRequest(res, parsed.error);

    const [row] = await db
      .select()
      .from(roleApplications)
      .where(and(eq(roleApplications.userId, req.user!.id), eq(roleApplications.role, parsed.data.role)))
      .orderBy(desc(roleApplications.createdAt))
      .limit(1);
    res.json({ application: row ? toJson(row) : null });
  } catch (err) {
    next(err);
  }
});
