import { inArray, like } from "drizzle-orm";
import request from "supertest";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../app.js";
import { db, pool } from "../db/client.js";
import { donations, organizations, userRoles, users, volunteerProfiles } from "../db/schema.js";

// Real local database. Test accounts use @track-test.example, far from every other test's location.
const app = createApp();
const PASSWORD = "correct-horse-battery";
const BASE = { lat: 30.0, lng: -170.0 };
let counter = 0;
const newEmail = () => `t${Date.now()}-${counter++}@track-test.example`;

async function cleanup() {
  const ids = (
    await db.select({ id: users.id }).from(users).where(like(users.email, "%@track-test.example"))
  ).map((u) => u.id);
  if (ids.length) {
    await db.delete(donations).where(inArray(donations.donorId, ids));
    await db.delete(organizations).where(inArray(organizations.ownerUserId, ids));
  }
  await db.delete(users).where(like(users.email, "%@track-test.example"));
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
  await db.insert(organizations).values({
    ownerUserId: person.id,
    name,
    address: `${name} street`,
    lat: BASE.lat + 0.05,
    lng: BASE.lng,
    phone: "+91 90000 00000",
  });
  return person;
}

async function makeVolunteer(name: string, available = true) {
  const person = await signUp(name);
  await db.insert(userRoles).values({ userId: person.id, role: "volunteer" });
  await db.insert(volunteerProfiles).values({
    userId: person.id,
    phone: "+91 98000 11111",
    area: "Test area",
    lat: BASE.lat + 0.01,
    lng: BASE.lng,
    vehicle: "bike",
    available,
  });
  return person;
}

type Person = Awaited<ReturnType<typeof signUp>>;

async function newDonation(donor: Person) {
  const created = await donor.agent.post("/api/donations").send({
    title: "Rice",
    category: "cooked_meals",
    quantity: 10,
    unit: "plates",
    expiresAt: new Date(Date.now() + 3 * 3600_000).toISOString(),
    pickupAddress: "1 Pickup Road",
    pickupLat: BASE.lat,
    pickupLng: BASE.lng,
  });
  return created.body.donation.id as string;
}

async function approve(donor: Person, ngo: Person, id: string) {
  const asked = await ngo.agent.post("/api/requests").send({ donationId: id });
  await donor.agent.post(`/api/requests/${asked.body.request.id}/approve`);
}

const track = (who: Person, id: string) => who.agent.get(`/api/track/${id}`);

describe("tracking a donation", () => {
  it("needs a login, and a malformed or unknown id is not found", async () => {
    const donor = await signUp("Donor");
    expect((await request(app).get("/api/track/00000000-0000-4000-8000-000000000000")).status).toBe(
      401,
    );
    expect((await track(donor, "nope")).status).toBe(404);
    expect((await track(donor, "00000000-0000-4000-8000-000000000000")).status).toBe(404);
  });

  it("is open only to the donor and the NGO that was approved", async () => {
    const donor = await signUp("Donor");
    const ngo = await makeNgo("Helper NGO");
    const other = await makeNgo("Other NGO");
    const stranger = await signUp("Stranger");
    const id = await newDonation(donor);
    await other.agent.post("/api/requests").send({ donationId: id });
    await approve(donor, ngo, id);

    expect((await track(donor, id)).body.viewer).toBe("donor");
    expect((await track(ngo, id)).body.viewer).toBe("ngo");
    expect((await track(other, id)).status).toBe(404); // asked, but was not chosen
    expect((await track(stranger, id)).status).toBe(404);
  });

  it("follows the food from the donor, to the road, to the NGO, and shows the volunteer only after they accept", async () => {
    const donor = await signUp("Donor");
    const ngo = await makeNgo("Helper NGO");
    const id = await newDonation(donor);

    // No NGO yet: the donor can look, the map shows the food at the pickup.
    let res = await track(donor, id);
    expect(res.body).toMatchObject({
      stage: "waiting_for_ngo",
      foodAt: "pickup",
      ngo: null,
      volunteer: null,
    });

    await approve(donor, ngo, id);
    res = await track(donor, id);
    expect(res.body).toMatchObject({
      stage: "waiting_for_volunteer",
      foodAt: "pickup",
      volunteer: null,
    });
    expect(res.body.ngo).toMatchObject({ name: "Helper NGO", address: "Helper NGO street" });

    // A volunteer is offered the job: nobody sees them yet.
    const vee = await makeVolunteer("Vee", false);
    await vee.agent.put("/api/volunteer/availability").send({ available: true });
    for (const who of [donor, ngo]) {
      res = await track(who, id);
      expect(res.body).toMatchObject({ stage: "offered", foodAt: "pickup", volunteer: null });
    }

    const job = (await vee.agent.get("/api/volunteer/me")).body.current;
    await vee.agent.post(`/api/volunteer/assignments/${job.id}/accept`);
    for (const who of [donor, ngo]) {
      res = await track(who, id);
      expect(res.body).toMatchObject({
        stage: "going_to_pickup",
        foodAt: "pickup",
        volunteer: { name: "Vee", phone: "+91 98000 11111", vehicle: "bike" },
      });
    }

    await vee.agent.post(`/api/volunteer/assignments/${job.id}/picked-up`);
    res = await track(ngo, id);
    expect(res.body).toMatchObject({ stage: "on_the_way", foodAt: "road" });
    expect(res.body.volunteer.pickedUpAt).toBeTruthy();

    await vee.agent.post(`/api/volunteer/assignments/${job.id}/delivered`);
    res = await track(donor, id);
    expect(res.body).toMatchObject({ stage: "delivered", foodAt: "ngo" });
    expect(res.body.volunteer.deliveredAt).toBeTruthy();
  });

  it("forgets a volunteer who said no", async () => {
    const donor = await signUp("Donor");
    const ngo = await makeNgo("Helper NGO");
    const vee = await makeVolunteer("Vee");
    const id = await newDonation(donor);
    await approve(donor, ngo, id);
    const job = (await vee.agent.get("/api/volunteer/me")).body.current;
    await vee.agent.post(`/api/volunteer/assignments/${job.id}/accept`);
    await vee.agent.post(`/api/volunteer/assignments/${job.id}/decline`);

    const res = await track(donor, id);
    expect(res.body).toMatchObject({ stage: "waiting_for_volunteer", volunteer: null });
  });
});
