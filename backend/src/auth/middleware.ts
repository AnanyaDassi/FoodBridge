import { eq } from "drizzle-orm";
import type { NextFunction, Request, Response } from "express";
import { db } from "../db/client.js";
import { userRoles, users, type Role } from "../db/schema.js";
import { COOKIE_NAME, verifySession } from "./token.js";

export type PublicUser = { id: string; email: string; name: string; roles: Role[] };

declare module "express-serve-static-core" {
  interface Request {
    user?: PublicUser;
  }
}

/** Load a user and their roles by id. Never returns the password hash. */
export async function loadUser(id: string): Promise<PublicUser | null> {
  const [row] = await db
    .select({ id: users.id, email: users.email, name: users.name })
    .from(users)
    .where(eq(users.id, id));
  if (!row) return null;
  const roles = await db.select({ role: userRoles.role }).from(userRoles).where(eq(userRoles.userId, id));
  return { ...row, roles: roles.map((r) => r.role) };
}

/** Put this in front of any route that needs a logged-in user. Answers 401 otherwise. */
export async function requireAuth(req: Request, res: Response, next: NextFunction) {
  try {
    const token = req.cookies?.[COOKIE_NAME];
    const userId = typeof token === "string" ? await verifySession(token) : null;
    // Roles are read from the database each time, so changes (e.g. NGO verified) apply at once.
    const user = userId ? await loadUser(userId) : null;
    if (!user) {
      res.status(401).json({ error: "Not logged in" });
      return;
    }
    req.user = user;
    next();
  } catch (err) {
    next(err);
  }
}

/** Use after requireAuth: only let through users holding at least one of these roles. */
export function requireRole(...allowed: Role[]) {
  return (req: Request, res: Response, next: NextFunction) => {
    if (!req.user?.roles.some((r) => allowed.includes(r))) {
      res.status(403).json({ error: "You do not have access to this" });
      return;
    }
    next();
  };
}
