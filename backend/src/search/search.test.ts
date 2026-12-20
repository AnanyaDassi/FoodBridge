import { eq, inArray, like, sql } from "drizzle-orm";
import request from "supertest";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../app.js";
import { db, pool } from "../db/client.js";
import { donations, organizations, userRoles, users, volunteerProfiles } from "../db/schema.js";

// Real local database. Test accounts use @search-test.example, far from every other test's location.
const app = createApp();
const PASSWORD = "correct-horse-battery";
const BASE = { lat: -50.0, lng: -120.0 };
let counter = 0;
const newEmail = () => `q${Date.now()}-${counter++}@search-test.example`;

async function cleanup() {
  const ids = (await db.select({ id: users.id }).from(users).where(like(users.email, "%@search-test.example"))).map(
    (u) => u.id,
  );
  if (ids.length) {
    await db.delete(donations).where(inArray(donations.donorId, ids));
    await db.delete(organizations).where(inArray(organizations.ownerUserId, ids));
  }
  await db.delete(users).where(like(users.email, "%@search-test.example"));
  await db.execute(
    // Applications made here alert real admins too; remove the alerts whose application is gone.
    sql`delete from notifications where type = 'application_waiting' and ref_id not in (select id from role_applications)`,
  );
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

async function makeVolunteer(name: string) {
  const person = await signUp(name);
  await db.insert(userRoles).values({ userId: person.id, role: "volunteer" });
  await db.insert(volunteerProfiles).values({
    userId: person.id,
    phone: "+91 98000 00000",
    area: "Test area",
    lat: BASE.lat,
    lng: BASE.lng,
    vehicle: "bike",
    available: true,
  });
  return person;
}

async function donate(donor: Person, title: string, pickupAddress = "1 Pickup Road") {
  const res = await donor.agent.post("/api/donations").send({
    title,
    category: "cooked_meals",
    quantity: 10,
    unit: "plates",
    expiresAt: new Date(Date.now() + 3 * 3600_000).toISOString(),
    pickupAddress,
    pickupLat: BASE.lat,
    pickupLng: BASE.lng,
  });
  return res.body.donation.id as string;
}

const search = async (person: Person, q: string) => {
  const res = await person.agent.get(`/api/search?q=${encodeURIComponent(q)}`);
  expect(res.status).toBe(200);
  return res.body.results as { kind: string; id: string; title: string; status: string | null; detail: string | null; link: string }[];
};

describe("GET /api/search", () => {
  it("needs a login and at least 2 letters", async () => {
    expect((await request(app).get("/api/search?q=rice")).status).toBe(401);
    const me = await signUp("Me");
    expect((await me.agent.get("/api/search")).status).toBe(400);
    expect((await me.agent.get("/api/search?q=a")).status).toBe(400);
    expect((await me.agent.get(`/api/search?q=${"x".repeat(51)}`)).status).toBe(400);
  });

  it("finds my donations by title or pickup address, ignoring case, and links to where they live", async () => {
    const me = await signUp("Me");
    const active = await donate(me, "Zebra Biryani");
    const old = await donate(me, "Zebra Bread", "9 Zebra Lane");
    await db.update(donations).set({ status: "cancelled" }).where(eq(donations.id, old));
    await donate(me, "Something else");

    const found = await search(me, "zebra");
    expect(found.map((r) => r.id).sort()).toEqual([active, old].sort());
    expect(found.find((r) => r.id === active)).toMatchObject({ kind: "donation", status: "available", link: "/donor" });
    expect(found.find((r) => r.id === old)).toMatchObject({ status: "cancelled", link: "/history", detail: "9 Zebra Lane" });
    expect(await search(me, "no such thing")).toEqual([]);
  });

  it("only looks at my own donations", async () => {
    const me = await signUp("Me");
    const other = await signUp("Other");
    await donate(other, "Zebra Secret");
    expect(await search(me, "zebra")).toEqual([]);
  });

  it("treats % and _ as plain letters, not wildcards", async () => {
    const me = await signUp("Me");
    await donate(me, "100% rice");
    await donate(me, "Plain rice");
    expect((await search(me, "0% r")).map((r) => r.title)).toEqual(["100% rice"]);
    expect(await search(me, "__")).toEqual([]);
  });

  it("gives an NGO its requests and the open food, but not food that is already taken", async () => {
    const donor = await signUp("Donor");
    const ngo = await makeNgo("Helpers Trust");
    const open = await donate(donor, "Zebra open");
    const asked = await donate(donor, "Zebra asked");
    const taken = await donate(donor, "Zebra taken");
    await db.update(donations).set({ status: "approved" }).where(eq(donations.id, taken));
    const r = await ngo.agent.post("/api/requests").send({ donationId: asked });

    const found = await search(ngo, "zebra");
    expect(found.find((x) => x.kind === "request")).toMatchObject({ id: r.body.request.id, title: "Zebra asked", status: "pending", link: "/ngo" });
    const availableIds = found.filter((x) => x.kind === "available").map((x) => x.id);
    expect(availableIds).toContain(open);
    expect(availableIds).not.toContain(taken);
  });

  it("gives a volunteer their pickups, in progress or finished", async () => {
    const donor = await signUp("Donor");
    const ngo = await makeNgo("Helpers Trust");
    const vee = await makeVolunteer("Vee");
    const id = await donate(donor, "Zebra pickup");
    const a = await ngo.agent.post("/api/requests").send({ donationId: id });
    await donor.agent.post(`/api/requests/${a.body.request.id}/approve`);

    const live = await search(vee, "zebra");
    expect(live.find((x) => x.kind === "pickup")).toMatchObject({ title: "Zebra pickup", status: "assigned", link: "/volunteer" });

    const job = (await vee.agent.get("/api/volunteer/me")).body.current;
    await vee.agent.post(`/api/volunteer/assignments/${job.id}/accept`);
    expect((await search(vee, "zebra")).find((x) => x.kind === "pickup")).toMatchObject({ status: "accepted", link: "/volunteer" });
    await vee.agent.post(`/api/volunteer/assignments/${job.id}/picked-up`);
    await vee.agent.post(`/api/volunteer/assignments/${job.id}/delivered`);
    expect((await search(vee, "zebra")).find((x) => x.kind === "pickup")).toMatchObject({ status: "delivered", link: "/history" });
  });

  it("gives an admin the waiting applications, and nobody else", async () => {
    const admin = await signUp("Admin");
    await db.insert(userRoles).values({ userId: admin.id, role: "admin" });
    const applicant = await signUp("Zebra Person");
    await applicant.agent.post("/api/applications/ngo").send({
      name: "Zebra Aid",
      address: "1 Road",
      lat: BASE.lat,
      lng: BASE.lng,
      phone: "+91 98765 43210",
    });

    const found = await search(admin, "zebra");
    expect(found).toHaveLength(1);
    expect(found[0]).toMatchObject({ kind: "application", title: "Zebra Aid", status: "ngo", link: "/admin" });
    expect(await search(applicant, "zebra aid")).toEqual([]);
  });
});
