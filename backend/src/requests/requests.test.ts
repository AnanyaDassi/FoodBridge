import { eq, inArray, like } from "drizzle-orm";
import request from "supertest";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../app.js";
import { db, pool } from "../db/client.js";
import { donationRequests, donations, organizations, userRoles, users } from "../db/schema.js";

// Real local database. Test accounts use @request-test.example. Donations go first
// (their requests go with them), then organizations, then users.
const app = createApp();
const PASSWORD = "correct-horse-battery";
let counter = 0;
const newEmail = () => `r${Date.now()}-${counter++}@request-test.example`;

async function cleanup() {
  const ids = (await db.select({ id: users.id }).from(users).where(like(users.email, "%@request-test.example"))).map(
    (u) => u.id,
  );
  if (ids.length) {
    await db.delete(donations).where(inArray(donations.donorId, ids));
    await db.delete(organizations).where(inArray(organizations.ownerUserId, ids));
  }
  await db.delete(users).where(like(users.email, "%@request-test.example"));
}

beforeEach(cleanup);
afterAll(async () => {
  await cleanup();
  await pool.end();
});

async function signUp(name: string) {
  const agent = request.agent(app);
  const res = await agent
    .post("/api/auth/register")
    .send({ name, email: newEmail(), password: PASSWORD, roles: ["donor"] });
  return { agent, id: res.body.user.id as string };
}

/** A logged-in NGO with an organization at the given spot. */
async function makeNgo(name: string, lat = 60.0, lng = 10.0) {
  const person = await signUp(`${name} owner`);
  await db.insert(userRoles).values({ userId: person.id, role: "ngo" });
  const [org] = await db
    .insert(organizations)
    .values({ ownerUserId: person.id, name, address: `${name} street`, lat, lng, phone: "+91 99999 00000" })
    .returning();
  return { ...person, orgId: org!.id };
}

const donationBody = (overrides: Record<string, unknown> = {}) => ({
  title: "Rice",
  category: "cooked_meals",
  quantity: 10,
  unit: "plates",
  expiresAt: new Date(Date.now() + 3 * 3600_000).toISOString(),
  pickupAddress: "1 Pickup Road",
  pickupLat: 60.01,
  pickupLng: 10.01,
  ...overrides,
});

async function donate(donor: { agent: request.Agent }, overrides: Record<string, unknown> = {}) {
  const res = await donor.agent.post("/api/donations").send(donationBody(overrides));
  expect(res.status).toBe(201);
  return res.body.donation.id as string;
}

const statusOf = async (id: string) =>
  (await db.select({ s: donations.status }).from(donations).where(eq(donations.id, id)))[0]!.s;

describe("GET /api/donations/available", () => {
  it("is for NGOs only, and needs an organization", async () => {
    expect((await request(app).get("/api/donations/available")).status).toBe(401);
    const donor = await signUp("Donor");
    expect((await donor.agent.get("/api/donations/available")).status).toBe(403);

    const bare = await signUp("No Org");
    await db.insert(userRoles).values({ userId: bare.id, role: "ngo" });
    expect((await bare.agent.get("/api/donations/available")).status).toBe(409);
  });

  it("lists nearest first, with the distance, and hides what cannot be requested", async () => {
    const donor = await signUp("Donor");
    const ngo = await makeNgo("Near NGO", 60.0, 10.0);
    const far = await donate(donor, { title: "Far", pickupLat: 60.5, pickupLng: 10.0 });
    const near = await donate(donor, { title: "Near", pickupLat: 60.01, pickupLng: 10.0 });
    const cancelled = await donate(donor, { title: "Cancelled" });
    await db.update(donations).set({ status: "cancelled" }).where(eq(donations.id, cancelled));
    const [expired] = await db
      .insert(donations)
      .values({
        donorId: donor.id,
        title: "Expired",
        category: "bakery",
        quantity: "1",
        unit: "items",
        expiresAt: new Date(Date.now() - 60_000),
        pickupAddress: "x",
        pickupLat: 60.0,
        pickupLng: 10.0,
      })
      .returning();

    const res = await ngo.agent.get("/api/donations/available");
    expect(res.status).toBe(200);
    const mine = res.body.donations.filter((d: { id: string }) => [far, near, cancelled, expired!.id].includes(d.id));
    expect(mine.map((d: { title: string }) => d.title)).toEqual(["Near", "Far"]);
    expect(mine[0].distanceKm).toBeCloseTo(1.1, 0); // 0.01 degrees of latitude
    expect(mine[1].distanceKm).toBeCloseTo(55.6, 0);
    expect(mine[0].myRequest).toBeNull();
    expect(mine[0]).not.toHaveProperty("donorId");
  });
});

describe("GET /api/donations/available: filters, paging and order", () => {
  // The NGO is far from any real data, so only these test donations are within range.
  const HOME = { lat: 60.0, lng: 10.0 };
  const at = (km: number) => ({ pickupLat: HOME.lat + km / 111.19, pickupLng: HOME.lng });
  const hours = (h: number) => new Date(Date.now() + h * 3600_000).toISOString();
  type Row = { title: string; distanceKm: number };
  const titles = (res: { body: { donations: Row[] } }) => res.body.donations.map((d) => d.title);

  it("shows every distance when no distance filter is sent", async () => {
    const donor = await signUp("Donor");
    const ngo = await makeNgo("Home NGO", HOME.lat, HOME.lng);
    await donate(donor, { title: "Close", ...at(2) });
    const res = await ngo.agent.get("/api/donations/available?pageSize=50");
    expect(res.status).toBe(200);
    // Real donations thousands of km away are listed too, after the close one.
    expect(res.body.total).toBeGreaterThan(1);
    expect(titles(res)[0]).toBe("Close");
    expect(res.body.donations.some((d: Row) => d.distanceKm > 1000)).toBe(true);
  });

  it("filters by distance, food type and expiry, alone or together", async () => {
    const donor = await signUp("Donor");
    const ngo = await makeNgo("Home NGO", HOME.lat, HOME.lng);
    await donate(donor, { title: "A", category: "cooked_meals", expiresAt: hours(1), ...at(2) });
    await donate(donor, { title: "B", category: "bakery", expiresAt: hours(10), ...at(8) });
    await donate(donor, { title: "C", category: "cooked_meals", expiresAt: hours(30), ...at(40) });
    await donate(donor, { title: "D", category: "dairy", expiresAt: hours(5), ...at(80) });

    const get = async (qs: string) => {
      // Every case stays within 100 km unless it sets its own distance.
      const params = new URLSearchParams({ maxKm: "100", ...Object.fromEntries(new URLSearchParams(qs)) });
      return titles(await ngo.agent.get(`/api/donations/available?${params}`));
    };
    expect(await get("")).toEqual(["A", "B", "C", "D"]);
    expect(await get("maxKm=50")).toEqual(["A", "B", "C"]);
    expect(await get("maxKm=5")).toEqual(["A"]);
    expect(await get("category=cooked_meals")).toEqual(["A", "C"]);
    expect(await get("maxHours=6")).toEqual(["A", "D"]);
    expect(await get("category=cooked_meals&maxKm=50&maxHours=2")).toEqual(["A"]);
    expect(await get("category=dairy&maxKm=5")).toEqual([]);
  });

  it("sorts by distance, then by the soonest expiry", async () => {
    const donor = await signUp("Donor");
    const ngo = await makeNgo("Home NGO", HOME.lat, HOME.lng);
    await donate(donor, { title: "Far", expiresAt: hours(1), ...at(10) });
    await donate(donor, { title: "Same spot, later", expiresAt: hours(9), ...at(3) });
    await donate(donor, { title: "Same spot, sooner", expiresAt: hours(2), ...at(3) });
    await donate(donor, { title: "Nearest", expiresAt: hours(20), ...at(1) });
    const res = await ngo.agent.get("/api/donations/available?maxKm=50");
    expect(titles(res)).toEqual(["Nearest", "Same spot, sooner", "Same spot, later", "Far"]);
  });

  it("pages through the list, with the total", async () => {
    const donor = await signUp("Donor");
    const ngo = await makeNgo("Home NGO", HOME.lat, HOME.lng);
    for (let i = 1; i <= 5; i++) await donate(donor, { title: `D${i}`, ...at(i) });

    const page = (n: number) => ngo.agent.get(`/api/donations/available?maxKm=50&pageSize=2&page=${n}`);
    const first = await page(1);
    expect(first.body).toMatchObject({ total: 5, page: 1, pageSize: 2 });
    expect(titles(first)).toEqual(["D1", "D2"]);
    expect(titles(await page(2))).toEqual(["D3", "D4"]);
    expect(titles(await page(3))).toEqual(["D5"]);
    expect(titles(await page(4))).toEqual([]);
  });

  it("rejects values it cannot use", async () => {
    const ngo = await makeNgo("Home NGO");
    for (const qs of ["category=pizza", "maxKm=-3", "maxKm=abc", "maxHours=0", "page=0", "pageSize=500"]) {
      expect((await ngo.agent.get(`/api/donations/available?${qs}`)).status, qs).toBe(400);
    }
  });
});

describe("POST /api/requests", () => {
  it("is for NGOs only", async () => {
    const donor = await signUp("Donor");
    const id = await donate(donor);
    expect((await request(app).post("/api/requests").send({ donationId: id })).status).toBe(401);
    expect((await donor.agent.post("/api/requests").send({ donationId: id })).status).toBe(403);
  });

  it("creates a pending request and moves the donation to requested", async () => {
    const donor = await signUp("Donor");
    const ngo = await makeNgo("Helper NGO");
    const id = await donate(donor);

    const res = await ngo.agent.post("/api/requests").send({ donationId: id });
    expect(res.status).toBe(201);
    expect(res.body.request.status).toBe("pending");
    expect(await statusOf(id)).toBe("requested");

    const list = await ngo.agent.get("/api/donations/available");
    expect(list.body.donations.find((d: { id: string }) => d.id === id).myRequest).toBe("pending");
  });

  it("refuses the same NGO twice, but lets another NGO ask too", async () => {
    const donor = await signUp("Donor");
    const a = await makeNgo("NGO A");
    const b = await makeNgo("NGO B");
    const id = await donate(donor);
    expect((await a.agent.post("/api/requests").send({ donationId: id })).status).toBe(201);
    expect((await a.agent.post("/api/requests").send({ donationId: id })).status).toBe(409);
    expect((await b.agent.post("/api/requests").send({ donationId: id })).status).toBe(201);
    expect(await db.select().from(donationRequests).where(eq(donationRequests.donationId, id))).toHaveLength(2);
  });

  it("refuses unknown, malformed, expired and no-longer-available donations", async () => {
    const donor = await signUp("Donor");
    const ngo = await makeNgo("Helper NGO");
    expect((await ngo.agent.post("/api/requests").send({ donationId: "11111111-1111-4111-8111-111111111111" })).status).toBe(404);
    expect((await ngo.agent.post("/api/requests").send({ donationId: "nope" })).status).toBe(400);
    expect((await ngo.agent.post("/api/requests").send({})).status).toBe(400);

    const cancelled = await donate(donor);
    await db.update(donations).set({ status: "cancelled" }).where(eq(donations.id, cancelled));
    expect((await ngo.agent.post("/api/requests").send({ donationId: cancelled })).status).toBe(409);

    const expired = await donate(donor);
    await db.update(donations).set({ expiresAt: new Date(Date.now() - 1000) }).where(eq(donations.id, expired));
    expect((await ngo.agent.post("/api/requests").send({ donationId: expired })).status).toBe(409);
  });
});

describe("GET /api/requests/by-donation/:id", () => {
  it("shows the donor who is asking, nearest NGO first, and nobody else", async () => {
    const donor = await signUp("Donor");
    const other = await signUp("Other Donor");
    const far = await makeNgo("Far NGO", 60.5, 10.0);
    const near = await makeNgo("Near NGO", 60.02, 10.01);
    const id = await donate(donor);
    await far.agent.post("/api/requests").send({ donationId: id });
    await near.agent.post("/api/requests").send({ donationId: id });

    const res = await donor.agent.get(`/api/requests/by-donation/${id}`);
    expect(res.status).toBe(200);
    expect(res.body.requests.map((r: { ngo: { name: string } }) => r.ngo.name)).toEqual(["Near NGO", "Far NGO"]);
    expect(res.body.requests[0]).toMatchObject({ status: "pending", ngo: { phone: "+91 99999 00000" } });

    expect((await other.agent.get(`/api/requests/by-donation/${id}`)).status).toBe(404);
    // NGO accounts are donors too, so this is "not your donation", not "wrong role".
    expect((await near.agent.get(`/api/requests/by-donation/${id}`)).status).toBe(404);
    expect((await donor.agent.get("/api/requests/by-donation/nope")).status).toBe(404);
  });
});

describe("POST /api/requests/:id/approve", () => {
  async function setup() {
    const donor = await signUp("Donor");
    const a = await makeNgo("NGO A");
    const b = await makeNgo("NGO B");
    const c = await makeNgo("NGO C");
    const id = await donate(donor);
    const ra = (await a.agent.post("/api/requests").send({ donationId: id })).body.request.id as string;
    const rb = (await b.agent.post("/api/requests").send({ donationId: id })).body.request.id as string;
    const rc = (await c.agent.post("/api/requests").send({ donationId: id })).body.request.id as string;
    return { donor, a, b, c, id, ra, rb, rc };
  }

  it("approves one request, declines the others and approves the donation", async () => {
    const { donor, a, b, id, ra, rb, rc } = await setup();
    const res = await donor.agent.post(`/api/requests/${rb}/approve`);
    expect(res.status).toBe(200);

    const rows = await db.select().from(donationRequests).where(eq(donationRequests.donationId, id));
    const byId = Object.fromEntries(rows.map((r) => [r.id, r.status]));
    expect(byId).toEqual({ [ra]: "declined", [rb]: "approved", [rc]: "declined" });
    expect(rows.every((r) => r.decidedAt !== null)).toBe(true);
    expect(await statusOf(id)).toBe("approved");

    // The winner and a loser each see their own result.
    const won = await b.agent.get("/api/requests/mine");
    expect(won.body.requests[0]).toMatchObject({ status: "approved", donation: { id, status: "approved" } });
    // A declined request is no longer going on: it is in the history, not the list of open ones.
    expect((await a.agent.get("/api/requests/mine")).body.requests).toEqual([]);
    expect((await a.agent.get("/api/requests/history")).body.requests[0]).toMatchObject({ status: "declined" });

    // It leaves the list of things to ask for, and the donor sees who is coming.
    expect((await a.agent.get("/api/donations/available")).body.donations.some((d: { id: string }) => d.id === id)).toBe(false);
    const mine = await donor.agent.get("/api/donations/mine");
    expect(mine.body.donations[0]).toMatchObject({
      status: "approved",
      pendingRequests: 0,
      approvedNgo: { name: "NGO B", phone: "+91 99999 00000" },
    });
  });

  it("cannot be done twice, or on a declined request", async () => {
    const { donor, id, ra, rb } = await setup();
    expect((await donor.agent.post(`/api/requests/${rb}/approve`)).status).toBe(200);
    expect((await donor.agent.post(`/api/requests/${rb}/approve`)).status).toBe(409);
    expect((await donor.agent.post(`/api/requests/${ra}/approve`)).status).toBe(409);
    const approved = await db.select().from(donationRequests).where(eq(donationRequests.donationId, id));
    expect(approved.filter((r) => r.status === "approved")).toHaveLength(1);
  });

  it("belongs to the donor of that donation only", async () => {
    const { a, rb } = await setup();
    const stranger = await signUp("Stranger");
    expect((await request(app).post(`/api/requests/${rb}/approve`)).status).toBe(401);
    expect((await a.agent.post(`/api/requests/${rb}/approve`)).status).toBe(404); // an NGO cannot approve for the donor
    expect((await stranger.agent.post(`/api/requests/${rb}/approve`)).status).toBe(404);
    expect((await stranger.agent.post("/api/requests/nope/approve")).status).toBe(404);
    expect((await stranger.agent.post("/api/requests/11111111-1111-4111-8111-111111111111/approve")).status).toBe(404);
  });

  it("refuses an expired donation and changes nothing", async () => {
    const { donor, id, rb } = await setup();
    await db.update(donations).set({ expiresAt: new Date(Date.now() - 1000) }).where(eq(donations.id, id));
    expect((await donor.agent.post(`/api/requests/${rb}/approve`)).status).toBe(409);
    expect(await statusOf(id)).toBe("requested");
    const rows = await db.select().from(donationRequests).where(eq(donationRequests.donationId, id));
    expect(rows.every((r) => r.status === "pending")).toBe(true);
  });
});

describe("POST /api/requests/:id/reject", () => {
  async function setup(count = 2) {
    const donor = await signUp("Donor");
    const id = await donate(donor);
    const ngos = [];
    for (let i = 0; i < count; i++) {
      const ngo = await makeNgo(`NGO ${i + 1}`, 60.0 + i * 0.1, 10.0);
      const res = await ngo.agent.post("/api/requests").send({ donationId: id });
      ngos.push({ ngo, requestId: res.body.request.id as string });
    }
    return { donor, id, ngos };
  }
  const statusOfRequest = async (id: string) =>
    (await db.select({ s: donationRequests.status }).from(donationRequests).where(eq(donationRequests.id, id)))[0]!.s;

  it("declines that one request and leaves the others waiting", async () => {
    const { donor, id, ngos } = await setup(3);
    const res = await donor.agent.post(`/api/requests/${ngos[0]!.requestId}/reject`);
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: "declined", donationStatus: "requested" });

    expect(await statusOfRequest(ngos[0]!.requestId)).toBe("declined");
    expect(await statusOfRequest(ngos[1]!.requestId)).toBe("pending");
    expect(await statusOfRequest(ngos[2]!.requestId)).toBe("pending");
    expect(await statusOf(id)).toBe("requested");

    // The donor no longer sees it, the NGO sees it declined, and the others can still be approved.
    const list = await donor.agent.get(`/api/requests/by-donation/${id}`);
    expect(list.body.total).toBe(2);
    expect((await ngos[0]!.ngo.agent.get("/api/requests/mine")).body.requests).toEqual([]);
    expect((await ngos[0]!.ngo.agent.get("/api/requests/history")).body.requests[0].status).toBe("declined");
    expect((await donor.agent.post(`/api/requests/${ngos[1]!.requestId}/approve`)).status).toBe(200);
  });

  it("opens the donation to requests again when the last waiting request is rejected", async () => {
    const { donor, id, ngos } = await setup(2);
    await donor.agent.post(`/api/requests/${ngos[0]!.requestId}/reject`);
    const last = await donor.agent.post(`/api/requests/${ngos[1]!.requestId}/reject`);
    expect(last.body).toEqual({ status: "declined", donationStatus: "available" });
    expect(await statusOf(id)).toBe("available");

    const mine = await donor.agent.get("/api/donations/mine");
    expect(mine.body.donations[0]).toMatchObject({ status: "available", pendingRequests: 0 });

    // A new NGO can ask, but one that was turned down cannot ask again.
    const fresh = await makeNgo("Fresh NGO");
    expect((await fresh.agent.post("/api/requests").send({ donationId: id })).status).toBe(201);
    expect((await ngos[0]!.ngo.agent.post("/api/requests").send({ donationId: id })).status).toBe(409);
  });

  it("cannot be done twice, or after an approval", async () => {
    const { donor, ngos } = await setup(2);
    expect((await donor.agent.post(`/api/requests/${ngos[0]!.requestId}/reject`)).status).toBe(200);
    expect((await donor.agent.post(`/api/requests/${ngos[0]!.requestId}/reject`)).status).toBe(409);
    expect((await donor.agent.post(`/api/requests/${ngos[1]!.requestId}/approve`)).status).toBe(200);
    expect((await donor.agent.post(`/api/requests/${ngos[1]!.requestId}/reject`)).status).toBe(409);
    expect(await statusOfRequest(ngos[1]!.requestId)).toBe("approved");
  });

  it("belongs to the donor of that donation only", async () => {
    const { ngos } = await setup(1);
    const stranger = await signUp("Stranger");
    expect((await request(app).post(`/api/requests/${ngos[0]!.requestId}/reject`)).status).toBe(401);
    expect((await ngos[0]!.ngo.agent.post(`/api/requests/${ngos[0]!.requestId}/reject`)).status).toBe(404);
    expect((await stranger.agent.post(`/api/requests/${ngos[0]!.requestId}/reject`)).status).toBe(404);
    expect((await stranger.agent.post("/api/requests/nope/reject")).status).toBe(404);
    expect(await statusOfRequest(ngos[0]!.requestId)).toBe("pending");
  });
});

describe("GET /api/requests/by-donation/:id paging", () => {
  it("pages through many requests, nearest first, with the total", async () => {
    const donor = await signUp("Donor");
    const id = await donate(donor, { pickupLat: 60.0, pickupLng: 10.0 });
    for (let i = 1; i <= 7; i++) {
      const ngo = await makeNgo(`NGO ${i}`, 60.0 + i * 0.01, 10.0);
      await ngo.agent.post("/api/requests").send({ donationId: id });
    }
    const page = (n: number, size = 3) => donor.agent.get(`/api/requests/by-donation/${id}?page=${n}&pageSize=${size}`);
    const names = (res: { body: { requests: { ngo: { name: string } }[] } }) => res.body.requests.map((r) => r.ngo.name);

    const first = await page(1);
    expect(first.body).toMatchObject({ total: 7, page: 1, pageSize: 3 });
    expect(names(first)).toEqual(["NGO 1", "NGO 2", "NGO 3"]);
    expect(names(await page(3))).toEqual(["NGO 7"]);
    expect(names(await page(4))).toEqual([]);
    // The default is five at a time.
    expect((await donor.agent.get(`/api/requests/by-donation/${id}`)).body.requests).toHaveLength(5);
    expect((await donor.agent.get(`/api/requests/by-donation/${id}?pageSize=500`)).status).toBe(400);
  });
});

describe("the donor's list", () => {
  it("counts the requests that are waiting", async () => {
    const donor = await signUp("Donor");
    const a = await makeNgo("NGO A");
    const b = await makeNgo("NGO B");
    const id = await donate(donor);
    await a.agent.post("/api/requests").send({ donationId: id });
    await b.agent.post("/api/requests").send({ donationId: id });
    const mine = await donor.agent.get("/api/donations/mine");
    expect(mine.body.donations[0]).toMatchObject({ id, status: "requested", pendingRequests: 2, approvedNgo: null });
  });
});
