import { eq, inArray, like } from "drizzle-orm";
import request from "supertest";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../app.js";
import { db, pool } from "../db/client.js";
import { assignments, donations, organizations, userRoles, users, volunteerProfiles } from "../db/schema.js";

// Real local database. Test accounts use @volunteer-test.example, and everything happens far
// from the other tests' locations and from real data, so only these volunteers are in range.
// Donations go first (their assignments and requests go with them), then organizations, then users.
const app = createApp();
const PASSWORD = "correct-horse-battery";
const BASE = { lat: -40.0, lng: 100.0 };
const at = (km: number) => ({ lat: BASE.lat + km / 111.19, lng: BASE.lng });
let counter = 0;
const newEmail = () => `v${Date.now()}-${counter++}@volunteer-test.example`;

async function cleanup() {
  const ids = (await db.select({ id: users.id }).from(users).where(like(users.email, "%@volunteer-test.example"))).map(
    (u) => u.id,
  );
  if (ids.length) {
    await db.delete(donations).where(inArray(donations.donorId, ids));
    await db.delete(organizations).where(inArray(organizations.ownerUserId, ids));
  }
  await db.delete(users).where(like(users.email, "%@volunteer-test.example"));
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

async function makeNgo(name: string) {
  const person = await signUp(`${name} owner`);
  await db.insert(userRoles).values({ userId: person.id, role: "ngo" });
  await db
    .insert(organizations)
    .values({ ownerUserId: person.id, name, address: `${name} street`, lat: BASE.lat, lng: BASE.lng, phone: "+91 90000 00000" });
  return person;
}

/** An approved volunteer living `km` north of the base point. */
async function makeVolunteer(name: string, km: number, available = true) {
  const person = await signUp(name);
  await db.insert(userRoles).values({ userId: person.id, role: "volunteer" });
  await db.insert(volunteerProfiles).values({
    userId: person.id,
    phone: "+91 98000 00000",
    area: "Test area",
    ...at(km),
    vehicle: "bike",
    available,
  });
  return person;
}

type Person = Awaited<ReturnType<typeof signUp>>;

/** A donation at the base point that an NGO asked for and the donor approved. */
async function approvedDonation(donor: Person, ngo: Person, title = "Rice") {
  const created = await donor.agent.post("/api/donations").send({
    title,
    category: "cooked_meals",
    quantity: 10,
    unit: "plates",
    expiresAt: new Date(Date.now() + 3 * 3600_000).toISOString(),
    pickupAddress: "1 Pickup Road",
    pickupLat: BASE.lat,
    pickupLng: BASE.lng,
  });
  const id = created.body.donation.id as string;
  const asked = await ngo.agent.post("/api/requests").send({ donationId: id });
  const approved = await donor.agent.post(`/api/requests/${asked.body.request.id}/approve`);
  expect(approved.status).toBe(200);
  return { id, approved };
}

const statusOf = async (id: string) =>
  (await db.select({ s: donations.status }).from(donations).where(eq(donations.id, id)))[0]!.s;
const currentOf = async (v: Person) => (await v.agent.get("/api/volunteer/me")).body.current;
/** The volunteer says yes to the pickup they were offered. */
const accept = (v: Person, assignmentId: string) => v.agent.post(`/api/volunteer/assignments/${assignmentId}/accept`);

describe("volunteer access and availability", () => {
  it("needs a login and the volunteer role", async () => {
    expect((await request(app).get("/api/volunteer/me")).status).toBe(401);
    const donor = await signUp("Just a donor");
    expect((await donor.agent.get("/api/volunteer/me")).status).toBe(403);
    expect((await donor.agent.put("/api/volunteer/availability").send({ available: true })).status).toBe(403);
  });

  it("starts unavailable with no pickup, and can be switched on and off", async () => {
    const v = await makeVolunteer("Vee", 1, false);
    const me = await v.agent.get("/api/volunteer/me");
    expect(me.body).toMatchObject({ profile: { available: false, area: "Test area", vehicle: "bike" }, current: null });

    const on = await v.agent.put("/api/volunteer/availability").send({ available: true });
    expect(on.body.profile.available).toBe(true);
    const off = await v.agent.put("/api/volunteer/availability").send({ available: false });
    expect(off.body.profile.available).toBe(false);
    expect((await v.agent.get("/api/volunteer/me")).body.profile.available).toBe(false);
  });

  it("rejects anything but true or false", async () => {
    const v = await makeVolunteer("Vee", 1);
    for (const body of [{}, { available: "yes" }, { available: 1 }]) {
      expect((await v.agent.put("/api/volunteer/availability").send(body)).status).toBe(400);
    }
  });
});

describe("assignment when the donor approves", () => {
  it("goes to the nearest volunteer who is free, and everyone can see who", async () => {
    const donor = await signUp("Donor");
    const ngo = await makeNgo("Helper NGO");
    const near = await makeVolunteer("Near Vee", 1);
    const far = await makeVolunteer("Far Vee", 5);
    const off = await makeVolunteer("Off Vee", 0.2, false); // closest, but not available

    const { id, approved } = await approvedDonation(donor, ngo);
    expect(approved.body.volunteerAssigned).toBe(true);
    expect(await statusOf(id)).toBe("assigned");

    const job = await currentOf(near);
    expect(job).toMatchObject({
      status: "assigned",
      distanceKm: 1,
      donation: { title: "Rice", pickupAddress: "1 Pickup Road", status: "assigned" },
      donor: { name: "Donor" },
      ngo: { name: "Helper NGO", address: "Helper NGO street", phone: "+91 90000 00000" },
    });
    expect(job.route).toBeNull(); // an offer shows the distance, not where to go
    expect(await currentOf(far)).toBeNull();
    expect(await currentOf(off)).toBeNull();

    // Until the volunteer says yes, nobody is told who is coming.
    expect((await donor.agent.get("/api/donations/mine")).body.donations[0].volunteer).toBeNull();
    expect((await ngo.agent.get("/api/requests/mine")).body.requests[0].volunteer).toBeNull();

    expect((await accept(near, job.id)).status).toBe(200);
    const mine = await donor.agent.get("/api/donations/mine");
    expect(mine.body.donations[0]).toMatchObject({ status: "assigned", volunteer: { name: "Near Vee", phone: "+91 98000 00000" } });
    const asked = await ngo.agent.get("/api/requests/mine");
    expect(asked.body.requests[0].volunteer).toEqual({ name: "Near Vee", phone: "+91 98000 00000" });
    expect(asked.body.requests[0].donation.status).toBe("assigned");
  });

  it("is not given to a volunteer who lives too far away", async () => {
    const donor = await signUp("Donor");
    const ngo = await makeNgo("Helper NGO");
    const faraway = await makeVolunteer("Faraway Vee", 45);
    const { id, approved } = await approvedDonation(donor, ngo);
    expect(approved.body.volunteerAssigned).toBe(false);
    expect(await statusOf(id)).toBe("approved");
    expect(await currentOf(faraway)).toBeNull();
  });

  it("waits when nobody is free, and goes to the first volunteer who switches on", async () => {
    const donor = await signUp("Donor");
    const ngo = await makeNgo("Helper NGO");
    const vee = await makeVolunteer("Vee", 2, false);
    const { id, approved } = await approvedDonation(donor, ngo);
    expect(approved.body.volunteerAssigned).toBe(false);
    expect(await statusOf(id)).toBe("approved");

    const on = await vee.agent.put("/api/volunteer/availability").send({ available: true });
    expect(on.body.current).toMatchObject({ status: "assigned", donation: { title: "Rice" } });
    expect(await statusOf(id)).toBe("assigned");
  });

  it("never gives a volunteer a second job, and hands the waiting one over after a delivery", async () => {
    const donor = await signUp("Donor");
    const ngo = await makeNgo("Helper NGO");
    const vee = await makeVolunteer("Vee", 1);
    const first = await approvedDonation(donor, ngo, "First");
    const second = await approvedDonation(donor, ngo, "Second");
    expect(first.approved.body.volunteerAssigned).toBe(true);
    expect(second.approved.body.volunteerAssigned).toBe(false);
    expect(await statusOf(second.id)).toBe("approved");

    const job = await currentOf(vee);
    expect((await accept(vee, job.id)).status).toBe(200);
    expect((await vee.agent.post(`/api/volunteer/assignments/${job.id}/picked-up`)).status).toBe(200);
    const done = await vee.agent.post(`/api/volunteer/assignments/${job.id}/delivered`);
    expect(done.status).toBe(200);
    expect(done.body.current).toMatchObject({ status: "assigned", donation: { title: "Second" } });
    expect(await statusOf(first.id)).toBe("delivered");
    expect(await statusOf(second.id)).toBe("assigned");
  });
});

describe("a volunteer's pickup", () => {
  async function oneJob() {
    const donor = await signUp("Donor");
    const ngo = await makeNgo("Helper NGO");
    const vee = await makeVolunteer("Vee", 1);
    const { id } = await approvedDonation(donor, ngo);
    const job = await currentOf(vee);
    return { donor, ngo, vee, id, job };
  }

  it("goes offered, accepted, picked up, delivered, in that order", async () => {
    const { donor, vee, id, job } = await oneJob();
    const act = (what: string) => vee.agent.post(`/api/volunteer/assignments/${job.id}/${what}`);

    expect((await act("delivered")).status).toBe(409); // not collected yet
    const early = await act("picked-up");
    expect(early.status).toBe(409); // not accepted yet
    expect(early.body.error).toMatch(/accept/i);

    const accepted = await act("accept");
    expect(accepted.status).toBe(200);
    expect(accepted.body.current).toMatchObject({
      status: "accepted",
      route: { pickup: { lat: BASE.lat, lng: BASE.lng }, ngo: { lat: BASE.lat, lng: BASE.lng } },
    });
    expect(accepted.body.current.acceptedAt).not.toBeNull();
    expect(accepted.body.profile).toMatchObject({ lat: expect.any(Number), lng: expect.any(Number) });
    expect((await act("accept")).status).toBe(409); // already accepted
    expect((await act("delivered")).status).toBe(409);

    const picked = await act("picked-up");
    expect(picked.status).toBe(200);
    expect(picked.body.current).toMatchObject({ status: "picked_up", donation: { status: "picked_up" } });
    expect(await statusOf(id)).toBe("picked_up");
    expect((await donor.agent.get("/api/donations/mine")).body.donations[0].status).toBe("picked_up");
    expect((await act("picked-up")).status).toBe(409);
    expect((await act("decline")).status).toBe(409); // too late to say no

    const delivered = await act("delivered");
    expect(delivered.status).toBe(200);
    expect(delivered.body.current).toBeNull();
    expect(await statusOf(id)).toBe("delivered");
    // A finished donation leaves the donor's active list.
    expect((await donor.agent.get("/api/donations/mine")).body.donations).toHaveLength(0);
    expect((await act("delivered")).status).toBe(409);
  });

  it("can be declined, and then goes to the next nearest volunteer", async () => {
    const { donor, vee, id, job } = await oneJob();
    const next = await makeVolunteer("Next Vee", 4);

    const declined = await vee.agent.post(`/api/volunteer/assignments/${job.id}/decline`);
    expect(declined.status).toBe(200);
    expect(declined.body.current).toBeNull(); // they are free, but this donation is not offered to them again
    const offered = await currentOf(next);
    expect(offered).toMatchObject({ status: "assigned", donation: { title: "Rice" } });
    expect(await statusOf(id)).toBe("assigned");
    expect((await donor.agent.get("/api/donations/mine")).body.donations[0].volunteer).toBeNull();
    await accept(next, offered.id);
    expect((await donor.agent.get("/api/donations/mine")).body.donations[0].volunteer.name).toBe("Next Vee");

    const rows = await db.select().from(assignments).where(eq(assignments.donationId, id));
    expect(rows.map((r) => r.status).sort()).toEqual(["accepted", "declined"]);
    expect(rows.find((r) => r.status === "declined")!.declinedAt).not.toBeNull();
  });

  it("goes back to waiting when nobody else is free, and is not re-offered to the one who declined", async () => {
    const { vee, id, job } = await oneJob();
    await vee.agent.post(`/api/volunteer/assignments/${job.id}/decline`);
    expect(await statusOf(id)).toBe("approved");
    expect(await currentOf(vee)).toBeNull();
    // Even switching availability off and on does not bring it back to them.
    await vee.agent.put("/api/volunteer/availability").send({ available: false });
    const on = await vee.agent.put("/api/volunteer/availability").send({ available: true });
    expect(on.body.current).toBeNull();
    expect(await statusOf(id)).toBe("approved");
  });

  it("belongs to that volunteer only", async () => {
    const { ngo, job } = await oneJob();
    const other = await makeVolunteer("Other Vee", 3);
    for (const what of ["accept", "picked-up", "delivered", "decline"]) {
      expect((await other.agent.post(`/api/volunteer/assignments/${job.id}/${what}`)).status).toBe(404);
      expect((await ngo.agent.post(`/api/volunteer/assignments/${job.id}/${what}`)).status).toBe(403);
      expect((await request(app).post(`/api/volunteer/assignments/${job.id}/${what}`)).status).toBe(401);
      expect((await other.agent.post(`/api/volunteer/assignments/nope/${what}`)).status).toBe(404);
    }
    expect(await currentOf(other)).toBeNull();
  });

  it("can be declined after accepting, as long as the food is not collected, and is offered on", async () => {
    const { donor, vee, id, job } = await oneJob();
    const next = await makeVolunteer("Next Vee", 4);
    await accept(vee, job.id);
    expect((await donor.agent.get("/api/donations/mine")).body.donations[0].volunteer.name).toBe("Vee");

    const declined = await vee.agent.post(`/api/volunteer/assignments/${job.id}/decline`);
    expect(declined.status).toBe(200);
    expect(declined.body.current).toBeNull();
    // The donor no longer sees Vee, and the next volunteer has an offer, not a job.
    expect((await donor.agent.get("/api/donations/mine")).body.donations[0].volunteer).toBeNull();
    expect(await currentOf(next)).toMatchObject({ status: "assigned" });
    expect(await statusOf(id)).toBe("assigned");
  });

  it("counts an offer as a volunteer's one job at a time", async () => {
    const donor = await signUp("Donor");
    const ngo = await makeNgo("Helper NGO");
    const vee = await makeVolunteer("Vee", 1);
    await approvedDonation(donor, ngo, "First");
    const second = await approvedDonation(donor, ngo, "Second");
    // Vee has not answered the first offer, so the second donation keeps waiting.
    expect(second.approved.body.volunteerAssigned).toBe(false);
    expect((await currentOf(vee)).donation.title).toBe("First");
  });

  it("cannot be accepted or collected once the food has expired", async () => {
    const { vee, id, job } = await oneJob();
    await db.update(donations).set({ expiresAt: new Date(Date.now() - 1000) }).where(eq(donations.id, id));
    expect((await accept(vee, job.id)).status).toBe(409);
    expect((await vee.agent.post(`/api/volunteer/assignments/${job.id}/picked-up`)).status).toBe(409);
    expect(await statusOf(id)).toBe("assigned");
  });

  it("cannot be collected after accepting if the food expired in the meantime", async () => {
    const { vee, id, job } = await oneJob();
    await accept(vee, job.id);
    await db.update(donations).set({ expiresAt: new Date(Date.now() - 1000) }).where(eq(donations.id, id));
    const res = await vee.agent.post(`/api/volunteer/assignments/${job.id}/picked-up`);
    expect(res.status).toBe(409);
    expect(await statusOf(id)).toBe("assigned");
  });

  it("is not offered for food that has already expired", async () => {
    const donor = await signUp("Donor");
    const ngo = await makeNgo("Helper NGO");
    const vee = await makeVolunteer("Vee", 1, false);
    const { id } = await approvedDonation(donor, ngo);
    await db.update(donations).set({ expiresAt: new Date(Date.now() - 1000) }).where(eq(donations.id, id));
    const on = await vee.agent.put("/api/volunteer/availability").send({ available: true });
    expect(on.body.current).toBeNull();
    expect(await statusOf(id)).toBe("approved");
  });
});
