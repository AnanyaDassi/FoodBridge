import { and, eq, inArray } from "drizzle-orm";
import type { db } from "../db/client.js";
import { notifications, userRoles, type NotificationType } from "../db/schema.js";

/** Either the database itself or a transaction, so a notification is saved with what caused it. */
type Executor = Pick<typeof db, "insert" | "delete" | "select">;

type Draft = {
  type: NotificationType;
  message: string;
  link: string;
  refId?: string;
};

/** Tell one or more people something. Does nothing for an empty list. */
export async function notify(executor: Executor, userIds: string | string[], draft: Draft) {
  const ids = [...new Set(Array.isArray(userIds) ? userIds : [userIds])];
  if (ids.length === 0) return;
  await executor.insert(notifications).values(
    ids.map((userId) => ({
      userId,
      type: draft.type,
      message: draft.message,
      link: draft.link,
      refId: draft.refId ?? null,
    })),
  );
}

/** Remove the notifications about something that has been dealt with, for everyone who had one. */
export async function resolve(executor: Executor, types: NotificationType[], refIds: string | string[]) {
  const ids = Array.isArray(refIds) ? refIds : [refIds];
  if (ids.length === 0) return;
  await executor.delete(notifications).where(and(inArray(notifications.type, types), inArray(notifications.refId, ids)));
}

/** Everyone who is an admin. */
export async function adminIds(executor: Executor): Promise<string[]> {
  const rows = await executor.select({ id: userRoles.userId }).from(userRoles).where(eq(userRoles.role, "admin"));
  return rows.map((r) => r.id);
}
