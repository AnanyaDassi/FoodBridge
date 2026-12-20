import { and, desc, eq, gt, ilike, inArray, or, sql } from "drizzle-orm";
import { Router } from "express";
import { z } from "zod";
import { requireAuth } from "../auth/middleware.js";
import { db } from "../db/client.js";
import { assignments, donationRequests, donations, organizations, roleApplications, users } from "../db/schema.js";
import { ACTIVE_STATUSES } from "../domain/donationStatus.js";
import { badRequest } from "../http.js";

export const searchRouter = Router();

searchRouter.use(requireAuth);

/** How many matches of each kind are returned. */
const PER_KIND = 5;

const querySchema = z.object({
  q: z.string("Type something to search for.").trim().min(2, "Type at least 2 letters.").max(50, "Use at most 50 letters."),
});

type Result = {
  kind: "donation" | "request" | "available" | "pickup" | "application";
  id: string;
  title: string;
  /** The status shown next to the title, in the database's words. */
  status: string | null;
  /** A second line, like where the food is or who applied. */
  detail: string | null;
  /** The page it lives on. */
  link: string;
};

/** Makes % and _ in what was typed match themselves, instead of acting as wildcards. */
const contains = (text: string) => `%${text.replace(/[\\%_]/g, "\\$&")}%`;

/**
 * Looks for what I typed in the things I can see: my own donations, my organization's requests
 * and the food open to it, my pickups, and (for admins) the applications waiting.
 */
searchRouter.get("/", async (req, res, next) => {
  try {
    const parsed = querySchema.safeParse(req.query);
    if (!parsed.success) return badRequest(res, parsed.error);
    const pattern = contains(parsed.data.q);
    const me = req.user!;
    const results: Result[] = [];

    if (me.roles.includes("donor")) {
      const rows = await db
        .select()
        .from(donations)
        .where(and(eq(donations.donorId, me.id), or(ilike(donations.title, pattern), ilike(donations.pickupAddress, pattern))))
        .orderBy(desc(donations.updatedAt), desc(donations.id))
        .limit(PER_KIND);
      for (const d of rows) {
        results.push({
          kind: "donation",
          id: d.id,
          title: d.title,
          status: d.status,
          detail: d.pickupAddress,
          link: (ACTIVE_STATUSES as readonly string[]).includes(d.status) ? "/donor" : "/history",
        });
      }
    }

    if (me.roles.includes("ngo")) {
      const [org] = await db.select().from(organizations).where(eq(organizations.ownerUserId, me.id));
      if (org) {
        const mine = await db
          .select({ request: donationRequests, donation: donations })
          .from(donationRequests)
          .innerJoin(donations, eq(donations.id, donationRequests.donationId))
          .where(and(eq(donationRequests.organizationId, org.id), ilike(donations.title, pattern)))
          .orderBy(desc(donationRequests.createdAt), desc(donationRequests.id))
          .limit(PER_KIND);
        for (const { request, donation } of mine) {
          results.push({
            kind: "request",
            id: request.id,
            title: donation.title,
            status: request.status,
            detail: null,
            link: "/ngo",
          });
        }

        const open = await db
          .select()
          .from(donations)
          .where(
            and(
              inArray(donations.status, ["available", "requested"]),
              gt(donations.expiresAt, sql`now()`),
              ilike(donations.title, pattern),
            ),
          )
          .orderBy(donations.expiresAt, donations.id)
          .limit(PER_KIND);
        for (const d of open) {
          results.push({ kind: "available", id: d.id, title: d.title, status: null, detail: null, link: "/ngo" });
        }
      }
    }

    if (me.roles.includes("volunteer")) {
      const rows = await db
        .select({ assignment: assignments, donation: donations })
        .from(assignments)
        .innerJoin(donations, eq(donations.id, assignments.donationId))
        .where(and(eq(assignments.volunteerUserId, me.id), ilike(donations.title, pattern)))
        .orderBy(desc(assignments.createdAt), desc(assignments.id))
        .limit(PER_KIND);
      for (const { assignment, donation } of rows) {
        results.push({
          kind: "pickup",
          id: assignment.id,
          title: donation.title,
          status: assignment.status,
          detail: donation.pickupAddress,
          link: assignment.status === "assigned" || assignment.status === "picked_up" ? "/volunteer" : "/history",
        });
      }
    }

    if (me.roles.includes("admin")) {
      const rows = await db
        .select({ application: roleApplications, name: users.name, email: users.email })
        .from(roleApplications)
        .innerJoin(users, eq(users.id, roleApplications.userId))
        .where(
          and(
            eq(roleApplications.status, "pending"),
            or(ilike(users.name, pattern), ilike(users.email, pattern), sql`${roleApplications.details}->>'name' ilike ${pattern}`),
          ),
        )
        .orderBy(roleApplications.createdAt, roleApplications.id)
        .limit(PER_KIND);
      for (const { application, name, email } of rows) {
        const details = application.details as { name?: string };
        results.push({
          kind: "application",
          id: application.id,
          title: application.role === "ngo" ? (details.name ?? name) : name,
          status: application.isChange ? "change" : application.role,
          detail: email,
          link: "/admin",
        });
      }
    }

    res.json({ results });
  } catch (err) {
    next(err);
  }
});
