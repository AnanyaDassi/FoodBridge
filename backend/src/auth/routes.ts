import { eq } from "drizzle-orm";
import { Router, type Response } from "express";
import { db } from "../db/client.js";
import { userRoles, users } from "../db/schema.js";
import { badRequest } from "../http.js";
import { loadUser, requireAuth } from "./middleware.js";
import { hashPassword, verifyPassword } from "./password.js";
import { loginSchema, registerSchema, updateAccountSchema } from "./schemas.js";
import { COOKIE_NAME, SESSION_MS, signSession } from "./token.js";

export const authRouter = Router();

const cookieOptions = {
  httpOnly: true, // JavaScript in the page cannot read it, so XSS cannot steal it
  sameSite: "lax", // not sent on cross-site POSTs, which blocks most CSRF
  secure: process.env.NODE_ENV === "production", // HTTPS only in production
  path: "/",
} as const;

async function startSession(res: Response, userId: string) {
  res.cookie(COOKIE_NAME, await signSession(userId), { ...cookieOptions, maxAge: SESSION_MS });
}

// A real hash of a throwaway password. Used so "no such email" takes as long as "wrong password",
// otherwise response time would reveal which emails are registered.
const dummyHash = hashPassword("not-a-real-password-just-for-timing");

/** PostgreSQL error code for "unique constraint violated". */
function isUniqueViolation(err: unknown): boolean {
  const e = err as { code?: string; cause?: { code?: string } };
  return e?.code === "23505" || e?.cause?.code === "23505";
}

authRouter.post("/register", async (req, res, next) => {
  try {
    const parsed = registerSchema.safeParse(req.body);
    if (!parsed.success) return badRequest(res, parsed.error);
    const { name, email, password, roles } = parsed.data;

    const passwordHash = await hashPassword(password);
    try {
      const id = await db.transaction(async (tx) => {
        const [created] = await tx
          .insert(users)
          .values({ name, email, passwordHash })
          .returning({ id: users.id });
        if (!created) throw new Error("Insert returned no row");
        await tx.insert(userRoles).values(roles.map((role) => ({ userId: created.id, role })));
        return created.id;
      });
      await startSession(res, id);
      res.status(201).json({ user: await loadUser(id) });
    } catch (err) {
      if (isUniqueViolation(err)) {
        res.status(409).json({
          error: "An account with this email already exists.",
          fields: { email: "An account with this email already exists." },
        });
        return;
      }
      throw err;
    }
  } catch (err) {
    next(err);
  }
});

authRouter.post("/login", async (req, res, next) => {
  try {
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) return badRequest(res, parsed.error);
    const { email, password } = parsed.data;

    const [row] = await db.select().from(users).where(eq(users.email, email));
    const ok = await verifyPassword(row ? row.passwordHash : await dummyHash, password);
    if (!row || !ok) {
      // Same message for "no such email" and "wrong password".
      res.status(401).json({ error: "Wrong email or password." });
      return;
    }
    await startSession(res, row.id);
    res.json({ user: await loadUser(row.id) });
  } catch (err) {
    next(err);
  }
});

authRouter.post("/logout", (_req, res) => {
  res.clearCookie(COOKIE_NAME, cookieOptions);
  res.status(204).end();
});

authRouter.get("/me", requireAuth, (req, res) => {
  res.json({ user: req.user });
});

/** Change my name. Email and roles are not changed here. */
authRouter.patch("/me", requireAuth, async (req, res, next) => {
  try {
    const parsed = updateAccountSchema.safeParse(req.body);
    if (!parsed.success) return badRequest(res, parsed.error);
    await db.update(users).set({ name: parsed.data.name }).where(eq(users.id, req.user!.id));
    res.json({ user: await loadUser(req.user!.id) });
  } catch (err) {
    next(err);
  }
});
