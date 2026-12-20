import { and, count, desc, eq, gt, sql } from "drizzle-orm";
import { Router } from "express";
import { z } from "zod";
import { requireAuth } from "../auth/middleware.js";
import { db } from "../db/client.js";
import { notifications } from "../db/schema.js";

export const notificationsRouter = Router();

notificationsRouter.use(requireAuth);

/** Only the newest this many are shown in the bell. */
const SHOWN = 20;
/** Anything older than this is not shown (and can be swept up later). */
const MAX_AGE_DAYS = 90;

const idSchema = z.uuid();

/** My notifications, newest first, and how many I have in all. */
notificationsRouter.get("/", async (req, res, next) => {
  try {
    const mine = and(
      eq(notifications.userId, req.user!.id),
      gt(notifications.createdAt, sql`now() - make_interval(days => ${MAX_AGE_DAYS})`),
    );
    const [counted] = await db.select({ total: count() }).from(notifications).where(mine);
    const rows = await db
      .select()
      .from(notifications)
      .where(mine)
      .orderBy(desc(notifications.createdAt), desc(notifications.id))
      .limit(SHOWN);

    res.json({
      unread: counted?.total ?? 0,
      notifications: rows.map((n) => ({
        id: n.id,
        type: n.type,
        message: n.message,
        link: n.link,
        createdAt: n.createdAt.toISOString(),
      })),
    });
  } catch (err) {
    next(err);
  }
});

/** Read them all: they are removed. */
notificationsRouter.post("/read-all", async (req, res, next) => {
  try {
    await db.delete(notifications).where(eq(notifications.userId, req.user!.id));
    res.status(204).end();
  } catch (err) {
    next(err);
  }
});

/** Read one: it is removed. Someone else's, or one already gone, does nothing. */
notificationsRouter.post("/:id/read", async (req, res, next) => {
  try {
    const id = idSchema.safeParse(req.params.id);
    if (id.success) {
      await db
        .delete(notifications)
        .where(and(eq(notifications.id, id.data), eq(notifications.userId, req.user!.id)));
    }
    res.status(204).end();
  } catch (err) {
    next(err);
  }
});
