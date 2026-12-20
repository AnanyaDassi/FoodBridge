import { eq, inArray, like } from "drizzle-orm";
import request from "supertest";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "./app.js";
import { db, pool } from "./db/client.js";
import { donations, organizations, userRoles, users, volunteerProfiles } from "./db/schema.js";

// Real local database. Test accounts use @history-test.example, far from every other test's location.
const app = createApp();
const PASSWORD = "correct-horse-battery";
const BASE = { lat: -60.0, lng: 160.0 };
const at = (km: number) => ({ lat: BASE.lat + km / 111.19, lng: BASE.lng });
let counter = 0;
const newEmail = () => `h${Date.now()}-${counter++}@history-test.example`;

async function cleanup() {
  const ids = (await db.select({ id: users.id }).from(users).where(like(users.email, "%@history-test.example"))).map(
    (u) => u.id,
  );
  if (ids.length) {
    await db.delete(donations).where(inArray(donations.donorId, ids));
    await db.delete(organizations).where(inArray(organizations.ownerUserId, ids));
  }
  await db.delete(users).where(like(users.email, "%@history-test.example"));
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
type Person = Awaited<ReturnType<typeof signUp>>;

async function makeNgo(name: string) {
  const person = await signUp(`${name} owner`);
  await db.insert(userRoles).values({ userId: person.id, role: "ngo" });
  await db
    .insert(organizations)
    .values({ ownerUserId: person.id, name, address: `${name} street`, lat: BASE.lat, lng: BASE.lng, phone: "+91 90000 00000" });
  return person;
}

async function makeVolunteer(name: string, km: number) {
  const person = await signUp(name);
  await db.insert(userRoles).values({ userId: person.id, role: "volunteer" });
  await db.insert(volunteerProfiles).values({
    userId: person.id,
    phone: "+91 98000 00000",
    area: "Test area",
    ...at(km),
    vehicle: "bike",
    available: true,
  });
  return person;
}

async function donate(donor: Person, title: string) {
  const res = await donor.agent.post("/api/donations").send({
    title,
    category: "cooked_meals",
    quantity: 10,
    unit: "plates",
    expiresAt: new Date(Date.now() + 3 * 3600_000).toISOString(),
    pickupAddress: "1 Pickup Road",
    pickupLat: BASE.lat,
    pickupLng: BASE.lng,
  });
  return res.body.donation.id as string;
}

/** Donate, get asked for, approve, and (with a volunteer) carry it all the way to delivered. */
async function deliver(donor: Person, ngo: Person, vee: Person, title: string) {
  const id = await donate(donor, title);
  const asked = await ngo.agent.post("/api/requests").send({ donationId: id });
  await donor.agent.post(`/api/requests/${asked.body.request.id}/approve`);
  const job = (await vee.agent.get("/api/volunteer/me")).body.current;
  await vee.agent.post(`/api/volunteer/assignments/${job.id}/accept`);
  await vee.agent.post(`/api/volunteer/assignments/${job.id}/picked-up`);
  await vee.agent.post(`/api/volunteer/assignments/${job.id}/delivered`);
  return { id, assignmentId: job.id as string };
}

describe("access", () => {
  it("needs a login and the right role", async () => {
    for (const path of ["/api/donations/history", "/api/requests/history", "/api/volunteer/history"]) {
      expect((await request(app).get(path)).status).toBe(401);
    }
    const donor = await signUp("Just a donor");
    expect((await donor.agent.get("/api/requests/history")).status).toBe(403);
    expect((await donor.agent.get("/api/volunteer/history")).status).toBe(403);
    expect((await donor.agent.get("/api/donations/history?page=0")).status).toBe(400);
    expect((await donor.agent.get("/api/donations/history?pageSize=100")).status).toBe(400);
  });
});

describe("GET /api/donations/history", () => {
  it("is empty at first, and does not list food that is still active", async () => {
    const donor = await signUp("Donor");
    await donate(donor, "Still here");
    expect((await donor.agent.get("/api/donations/history")).body).toMatchObject({ total: 0, donations: [] });
  });

  it("lists delivered, cancelled and expired donations, newest first, with who took and carried them", async () => {
    const donor = await signUp("Dora Donor");
    const ngo = await makeNgo("Helpers Trust");
    const vee = await makeVolunteer("Vee Volunteer", 1);
    const delivered = await deliver(donor, ngo, vee, "Delivered rice");
    const cancelled = await donate(donor, "Cancelled bread");
    const expired = await donate(donor, "Expired milk");
    await db.update(donations).set({ status: "cancelled" }).where(eq(donations.id, cancelled));
    await new Promise((r) => setTimeout(r, 20));
    await db.update(donations).set({ status: "expired", updatedAt: new Date() }).where(eq(donations.id, expired));

    const res = await donor.agent.get("/api/donations/history");
    expect(res.body.total).toBe(3);
    const byTitle = Object.fromEntries(res.body.donations.map((d: { title: string }) => [d.title, d]));
    expect(byTitle["Delivered rice"]).toMatchObject({
      id: delivered.id,
      status: "delivered",
      approvedNgo: { name: "Helpers Trust" },
      volunteer: { name: "Vee Volunteer" },
    });
    expect(byTitle["Cancelled bread"]).toMatchObject({ status: "cancelled", approvedNgo: null, volunteer: null });
    expect(byTitle["Expired milk"].status).toBe("expired");
    expect(res.body.donations[0].title).toBe("Expired milk"); // the most recently finished first
  });

  it("shows only my own, a page at a time", async () => {
    const me = await signUp("Me");
    const other = await signUp("Other");
    for (let i = 0; i < 3; i++) {
      const id = await donate(me, `Mine ${i}`);
      await db.update(donations).set({ status: "cancelled" }).where(eq(donations.id, id));
    }
    await db.update(donations).set({ status: "cancelled" }).where(eq(donations.id, await donate(other, "Theirs")));

    const first = await me.agent.get("/api/donations/history?pageSize=2");
    expect(first.body).toMatchObject({ total: 3, page: 1, pageSize: 2 });
    expect(first.body.donations).toHaveLength(2);
    const second = await me.agent.get("/api/donations/history?pageSize=2&page=2");
    expect(second.body.donations).toHaveLength(1);
    const titles = [...first.body.donations, ...second.body.donations].map((d: { title: string }) => d.title);
    expect(titles).not.toContain("Theirs");
    expect(new Set(titles).size).toBe(3);
  });
});

describe("GET /api/requests/history", () => {
  it("lists declined requests and delivered ones, not waiting or in-progress ones", async () => {
    const donor = await signUp("Donor");
    const ngo = await makeNgo("Helpers Trust");
    const rival = await makeNgo("Rival Trust");
    const vee = await makeVolunteer("Vee Volunteer", 1);

    // declined: the donor turns this NGO down
    const declinedId = await donate(donor, "Declined food");
    const asked = await ngo.agent.post("/api/requests").send({ donationId: declinedId });
    await donor.agent.post(`/api/requests/${asked.body.request.id}/reject`);
    // waiting: nobody has answered
    await ngo.agent.post("/api/requests").send({ donationId: await donate(donor, "Waiting food") });
    // delivered
    await rival.agent.post("/api/requests").send({ donationId: await donate(donor, "Not for us") });
    await deliver(donor, ngo, vee, "Delivered food");

    const res = await ngo.agent.get("/api/requests/history");
    expect(res.status).toBe(200);
    expect(res.body.total).toBe(2);
    const byTitle = Object.fromEntries(res.body.requests.map((r: { donation: { title: string } }) => [r.donation.title, r]));
    expect(byTitle["Declined food"]).toMatchObject({ status: "declined", volunteer: null, deliveredAt: null });
    expect(byTitle["Declined food"].donation.pickupAddress).toBeNull(); // the address is for the chosen NGO only
    expect(byTitle["Delivered food"]).toMatchObject({
      status: "approved",
      volunteer: { name: "Vee Volunteer" },
      donation: { status: "delivered", pickupAddress: "1 Pickup Road" },
    });
    expect(byTitle["Delivered food"].deliveredAt).not.toBeNull();
    expect(byTitle["Waiting food"]).toBeUndefined();

    // The open list is the opposite: only the waiting one. Declined and delivered have moved to history.
    const open = await ngo.agent.get("/api/requests/mine");
    expect(open.body.requests.map((r: { donation: { title: string } }) => r.donation.title)).toEqual(["Waiting food"]);
  });

  it("does not list an approved request whose food is still on its way", async () => {
    const donor = await signUp("Donor");
    const ngo = await makeNgo("Helpers Trust");
    const id = await donate(donor, "On its way");
    const asked = await ngo.agent.post("/api/requests").send({ donationId: id });
    await donor.agent.post(`/api/requests/${asked.body.request.id}/approve`);
    expect((await ngo.agent.get("/api/requests/history")).body).toMatchObject({ total: 0, requests: [] });
  });

  it("only shows my organization's, a page at a time", async () => {
    const donor = await signUp("Donor");
    const mine = await makeNgo("Mine Trust");
    const other = await makeNgo("Other Trust");
    for (let i = 0; i < 3; i++) {
      const id = await donate(donor, `Food ${i}`);
      const a = await mine.agent.post("/api/requests").send({ donationId: id });
      await donor.agent.post(`/api/requests/${a.body.request.id}/reject`);
    }
    const first = await mine.agent.get("/api/requests/history?pageSize=2");
    expect(first.body).toMatchObject({ total: 3, pageSize: 2 });
    expect(first.body.requests).toHaveLength(2);
    expect((await mine.agent.get("/api/requests/history?pageSize=2&page=2")).body.requests).toHaveLength(1);
    expect((await other.agent.get("/api/requests/history")).body.total).toBe(0);
  });
});

describe("GET /api/volunteer/history", () => {
  it("lists delivered and declined pickups, newest first, but not the one in progress", async () => {
    const donor = await signUp("Dora Donor");
    const ngo = await makeNgo("Helpers Trust");
    const vee = await makeVolunteer("Vee Volunteer", 1);
    const other = await makeVolunteer("Other Vee", 5);

    const first = await deliver(donor, ngo, vee, "Delivered food");

    // declined: Vee is given a pickup and says no, so Other Vee gets it
    const id = await donate(donor, "Declined food");
    const asked = await ngo.agent.post("/api/requests").send({ donationId: id });
    await donor.agent.post(`/api/requests/${asked.body.request.id}/approve`);
    const job = (await vee.agent.get("/api/volunteer/me")).body.current;
    await vee.agent.post(`/api/volunteer/assignments/${job.id}/decline`);

    // in progress for Other Vee, not history
    const res = await vee.agent.get("/api/volunteer/history");
    expect(res.status).toBe(200);
    expect(res.body.total).toBe(2);
    expect(res.body.pickups.map((p: { donation: { title: string } }) => p.donation.title)).toEqual([
      "Declined food",
      "Delivered food",
    ]);
    expect(res.body.pickups[0]).toMatchObject({ status: "declined", donor: { name: "Dora Donor" } });
    expect(res.body.pickups[1]).toMatchObject({
      id: first.assignmentId,
      status: "delivered",
      ngo: { name: "Helpers Trust" },
      donation: { title: "Delivered food", pickupAddress: "1 Pickup Road" },
    });
    expect((await other.agent.get("/api/volunteer/history")).body.total).toBe(0);
  });

  it("pages", async () => {
    const donor = await signUp("Donor");
    const ngo = await makeNgo("Helpers Trust");
    const vee = await makeVolunteer("Vee Volunteer", 1);
    for (let i = 0; i < 3; i++) await deliver(donor, ngo, vee, `Food ${i}`);
    const page1 = await vee.agent.get("/api/volunteer/history?pageSize=2");
    expect(page1.body).toMatchObject({ total: 3, pageSize: 2 });
    expect(page1.body.pickups).toHaveLength(2);
    expect((await vee.agent.get("/api/volunteer/history?pageSize=2&page=2")).body.pickups).toHaveLength(1);
  });
});
