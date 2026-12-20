import { like } from "drizzle-orm";
import request from "supertest";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../app.js";
import { db, pool } from "../db/client.js";
import { users } from "../db/schema.js";

// These tests talk to the real local database. Every test account uses an
// @auth-test.example address and is deleted afterwards (user_roles cascade).
const app = createApp();
const PASSWORD = "correct-horse-battery";
let counter = 0;
const newEmail = () => `t${Date.now()}-${counter++}@auth-test.example`;

async function cleanup() {
  await db.delete(users).where(like(users.email, "%@auth-test.example"));
}

beforeEach(cleanup);
afterAll(async () => {
  await cleanup();
  await pool.end();
});

function register(overrides: Record<string, unknown> = {}) {
  return request(app)
    .post("/api/auth/register")
    .send({ name: "Test Person", email: newEmail(), password: PASSWORD, roles: ["donor"], ...overrides });
}

describe("POST /api/auth/register", () => {
  it("creates the account, sets an httpOnly cookie and never returns the hash", async () => {
    const res = await register({ roles: ["donor", "volunteer", "donor"] });
    expect(res.status).toBe(201);
    expect(res.body.user.roles.sort()).toEqual(["donor", "volunteer"]);
    expect(JSON.stringify(res.body)).not.toContain("argon2");
    const cookie = res.headers["set-cookie"]?.[0] ?? "";
    expect(cookie).toContain("fb_session=");
    expect(cookie).toContain("HttpOnly");
    expect(cookie).toContain("SameSite=Lax");
  });

  it("lowercases the email and rejects a duplicate in any case", async () => {
    const email = newEmail();
    expect((await register({ email: email.toUpperCase() })).status).toBe(201);
    const again = await register({ email });
    expect(again.status).toBe(409);
    expect(again.body.fields.email).toBeTruthy();
  });

  it("rejects bad input with per-field messages", async () => {
    const res = await register({ email: "nope", password: "short", roles: [] });
    expect(res.status).toBe(400);
    expect(Object.keys(res.body.fields).sort()).toEqual(["email", "password", "roles"]);
  });

  it("refuses to self-assign admin", async () => {
    const res = await register({ roles: ["admin"] });
    expect(res.status).toBe(400);
    expect(res.body.fields.roles).toBeTruthy();
  });
});

describe("POST /api/auth/login", () => {
  it("logs in with the right password and rejects the wrong one", async () => {
    const email = newEmail();
    await register({ email });
    const ok = await request(app).post("/api/auth/login").send({ email, password: PASSWORD });
    expect(ok.status).toBe(200);
    expect(ok.headers["set-cookie"]?.[0]).toContain("fb_session=");

    const bad = await request(app).post("/api/auth/login").send({ email, password: "wrong-password-123" });
    expect(bad.status).toBe(401);
    expect(bad.headers["set-cookie"]).toBeUndefined();
  });

  it("gives the same answer for an unknown email as for a wrong password", async () => {
    const res = await request(app)
      .post("/api/auth/login")
      .send({ email: newEmail(), password: "whatever-password" });
    expect(res.status).toBe(401);
    expect(res.body.error).toBe("Wrong email or password.");
  });
});

describe("GET /api/auth/me and logout", () => {
  it("is 401 without a cookie, and 401 with a forged one", async () => {
    expect((await request(app).get("/api/auth/me")).status).toBe(401);
    const forged = await request(app).get("/api/auth/me").set("Cookie", "fb_session=not.a.token");
    expect(forged.status).toBe(401);
  });

  it("returns the user while the cookie is valid, and stops after logout", async () => {
    const agent = request.agent(app); // keeps cookies between calls, like a browser
    const email = newEmail();
    await agent
      .post("/api/auth/register")
      .send({ name: "Cookie Person", email, password: PASSWORD, roles: ["ngo"] });

    const me = await agent.get("/api/auth/me");
    expect(me.status).toBe(200);
    expect(me.body.user.email).toBe(email);
    expect(me.body.user.roles).toEqual(["ngo"]);

    expect((await agent.post("/api/auth/logout")).status).toBe(204);
    expect((await agent.get("/api/auth/me")).status).toBe(401);
  });
});
