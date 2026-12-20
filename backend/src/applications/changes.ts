import { and, eq } from "drizzle-orm";
import type { db } from "../db/client.js";
import { roleApplications, users } from "../db/schema.js";
import { adminIds, notify, resolve } from "../notifications/notify.js";

type Executor = Pick<typeof db, "insert" | "update" | "delete" | "select">;

/** What someone is waiting to change, so the admin and the person both know. */
const SUBJECT = { ngo: "NGO name, address, location or phone", volunteer: "volunteer phone number" } as const;

/** The change someone has asked for that no admin has decided yet, if any. */
export async function pendingChange(executor: Executor, userId: string, role: "ngo" | "volunteer") {
  const [row] = await executor
    .select()
    .from(roleApplications)
    .where(
      and(
        eq(roleApplications.userId, userId),
        eq(roleApplications.role, role),
        eq(roleApplications.status, "pending"),
        eq(roleApplications.isChange, true),
      ),
    );
  return row;
}

/**
 * Ask an admin to approve new details. If a request is already waiting, it is replaced with
 * the new details (and the admins are not told a second time).
 */
export async function requestChange(
  executor: Executor,
  userId: string,
  role: "ngo" | "volunteer",
  details: Record<string, unknown>,
) {
  const waiting = await pendingChange(executor, userId, role);
  if (waiting) {
    await executor.update(roleApplications).set({ details }).where(eq(roleApplications.id, waiting.id));
    return;
  }

  const [created] = await executor
    .insert(roleApplications)
    .values({ userId, role, details, isChange: true })
    .returning({ id: roleApplications.id });
  const [me] = await executor.select({ name: users.name }).from(users).where(eq(users.id, userId));
  await notify(executor, await adminIds(executor), {
    type: "application_waiting",
    message: `${me?.name ?? "Someone"} wants to change their ${SUBJECT[role]}.`,
    link: "/admin",
    refId: created!.id,
  });
}

/** Take back a waiting request, for example because the person changed their mind. */
export async function withdrawChange(executor: Executor, userId: string, role: "ngo" | "volunteer") {
  const waiting = await pendingChange(executor, userId, role);
  if (!waiting) return;
  await executor.delete(roleApplications).where(eq(roleApplications.id, waiting.id));
  await resolve(executor, ["application_waiting"], waiting.id);
}
