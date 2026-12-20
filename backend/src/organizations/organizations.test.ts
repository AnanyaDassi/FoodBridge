import { inArray, like } from "drizzle-orm";
import request from "supertest";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../app.js";
import { db, pool } from "../db/client.js";
import { organizations, userRoles, users } from "../db/schema.js";

// Real local database. Test accounts use @org-test.example and are removed afterwards
// (organizations first, because an owner with an organization cannot be deleted).
const app = createApp();
const PASSWORD = "correct-horse-battery";
let counter = 0;
const newEmail = () => `o${Date.now()}-${counter++}@org-test.example`;

async function cleanup() {
  const testUsers = await db.select({ id: users.id }).from(users).where(like(users.email, "%@org-test.example"));
  if (testUsers.length > 0) {
    await db.delete(organizations).where(inArray(organizations.ownerUserId, testUsers.map((u) => u.id)));
  }
  await db.delete(users).where(like(users.email, "%@org-test.example"));
}

beforeEach(cleanup);
afterAll(async () => {
  await cleanup();
  await pool.end();
});

/** Sign up as a donor, then give the account the ngo role directly (an admin would do this). */
async function loginAsNgo(withOrganization: boolean) {
  const agent = request.agent(app);
  const res = await agent
    .post("/api/auth/register")
    .send({ name: "Ngo Person", email: newEmail(), password: PASSWORD, roles: ["donor"] });
  const id = res.body.user.id as string;
  await db.insert(userRoles).values({ userId: id, role: "ngo" });
  if (withOrganization) {
    await db.insert(organizations).values({
      ownerUserId: id,
      name: "Test Foundation",
      address: "1 Test Road",
      lat: 13.04,
      lng: 80.23,
      phone: "123",
    });
  }
  return agent;
}

describe("GET /api/organizations/mine", () => {
  it("needs a login (401) and the ngo role (403)", async () => {
    expect((await request(app).get("/api/organizations/mine")).status).toBe(401);

    const donor = request.agent(app);
    await donor
      .post("/api/auth/register")
      .send({ name: "Donor Only", email: newEmail(), password: PASSWORD, roles: ["donor"] });
    expect((await donor.get("/api/organizations/mine")).status).toBe(403);
  });

  it("returns the organization linked to the logged-in NGO", async () => {
    const ngo = await loginAsNgo(true);
    const res = await ngo.get("/api/organizations/mine");
    expect(res.status).toBe(200);
    expect(res.body.organization).toMatchObject({ name: "Test Foundation", address: "1 Test Road" });
  });

  it("is 404 for an ngo role with no organization", async () => {
    const ngo = await loginAsNgo(false);
    expect((await ngo.get("/api/organizations/mine")).status).toBe(404);
  });
});
