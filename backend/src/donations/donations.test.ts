import { eq, inArray, like } from "drizzle-orm";
import request from "supertest";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../app.js";
import { db, pool } from "../db/client.js";
import { donations, users } from "../db/schema.js";

// Talks to the real local database. Test accounts use @donation-test.example and are
// removed afterwards (donations first, because a user with donations cannot be deleted).
const app = createApp();
const PASSWORD = "correct-horse-battery";
let counter = 0;
const newEmail = () => `d${Date.now()}-${counter++}@donation-test.example`;

async function cleanup() {
  const testUsers = await db.select({ id: users.id }).from(users).where(like(users.email, "%@donation-test.example"));
  if (testUsers.length > 0) {
    await db.delete(donations).where(inArray(donations.donorId, testUsers.map((u) => u.id)));
  }
  await db.delete(users).where(like(users.email, "%@donation-test.example"));
}

beforeEach(cleanup);
afterAll(async () => {
  await cleanup();
  await pool.end();
});

async function login(roles: string[]) {
  const agent = request.agent(app);
  await agent
    .post("/api/auth/register")
    .send({ name: "Test Donor", email: newEmail(), password: PASSWORD, roles });
  return agent;
}

const inHours = (h: number) => new Date(Date.now() + h * 3_600_000).toISOString();

const validDonation = () => ({
  title: "Veg biryani",
  category: "cooked_meals",
  quantity: 20,
  unit: "plates",
  expiresAt: inHours(3),
  pickupAddress: "12 Test Street",
  pickupLat: 13.08,
  pickupLng: 80.27,
});

describe("donations access", () => {
  it("needs a login (401) and the donor role (403)", async () => {
    expect((await request(app).get("/api/donations/mine")).status).toBe(401);
    expect((await request(app).post("/api/donations").send(validDonation())).status).toBe(401);

    const ngoOnly = await login(["ngo"]);
    expect((await ngoOnly.get("/api/donations/mine")).status).toBe(403);
    expect((await ngoOnly.post("/api/donations").send(validDonation())).status).toBe(403);
  });
});

describe("POST /api/donations", () => {
  it("creates a donation owned by the logged-in donor, starting as available", async () => {
    const donor = await login(["donor"]);
    const res = await donor.post("/api/donations").send({ ...validDonation(), notes: "  Contains nuts " });
    expect(res.status).toBe(201);
    expect(res.body.donation).toMatchObject({
      title: "Veg biryani",
      quantity: 20,
      unit: "plates",
      status: "available",
      notes: "Contains nuts",
    });
  });

  it("ignores any donorId or status sent in the body", async () => {
    const donor = await login(["donor"]);
    const other = await login(["donor"]);
    const otherId = (await other.get("/api/auth/me")).body.user.id;
    const res = await donor.post("/api/donations").send({ ...validDonation(), donorId: otherId, status: "delivered" });
    expect(res.status).toBe(201);
    expect(res.body.donation.status).toBe("available");
    expect((await other.get("/api/donations/mine")).body.donations).toHaveLength(0);
  });

  it("rejects bad input with per-field messages", async () => {
    const donor = await login(["donor"]);
    const res = await donor.post("/api/donations").send({
      ...validDonation(),
      title: "  ",
      quantity: 0,
      category: "pizza",
      expiresAt: inHours(-1),
      pickupLat: 120,
    });
    expect(res.status).toBe(400);
    expect(Object.keys(res.body.fields).sort()).toEqual(["category", "expiresAt", "pickupLat", "quantity", "title"]);
  });

  it("rejects a missing or invalid expiry", async () => {
    const donor = await login(["donor"]);
    const { expiresAt: _omit, ...withoutExpiry } = validDonation();
    expect((await donor.post("/api/donations").send(withoutExpiry)).body.fields.expiresAt).toBeTruthy();
    expect((await donor.post("/api/donations").send({ ...validDonation(), expiresAt: "soon" })).status).toBe(400);
  });
});

describe("GET /api/donations/mine", () => {
  it("lists only my active donations, soonest expiry first", async () => {
    const donor = await login(["donor"]);
    const other = await login(["donor"]);

    const later = await donor.post("/api/donations").send({ ...validDonation(), title: "Later", expiresAt: inHours(10) });
    await donor.post("/api/donations").send({ ...validDonation(), title: "Sooner", expiresAt: inHours(2) });
    const done = await donor.post("/api/donations").send({ ...validDonation(), title: "Done" });
    await other.post("/api/donations").send({ ...validDonation(), title: "Someone else's" });

    // Move one to a finished status and one forward in the workflow.
    await db.update(donations).set({ status: "delivered" }).where(eq(donations.id, done.body.donation.id));
    await db.update(donations).set({ status: "picked_up" }).where(eq(donations.id, later.body.donation.id));

    const res = await donor.get("/api/donations/mine");
    expect(res.status).toBe(200);
    expect(res.body.donations.map((d: { title: string }) => d.title)).toEqual(["Sooner", "Later"]);
    expect(res.body.donations[1].status).toBe("picked_up"); // picked up still counts as active
  });
});
