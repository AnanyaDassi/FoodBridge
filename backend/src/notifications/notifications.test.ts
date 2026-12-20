import { eq, inArray, like } from "drizzle-orm";
import request from "supertest";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../app.js";
import { db, pool } from "../db/client.js";
import { donations, notifications, organizations, userRoles, users, volunteerProfiles } from "../db/schema.js";

// Real local database. Test accounts use @notify-test.example, and the donations are in the
// middle of the Pacific, so no real volunteer is ever in range.
const app = createApp();
const PASSWORD = "correct-horse-battery";
const BASE = { lat: 0, lng: -140 };
const at = (km: number) => ({ lat: BASE.lat + km / 111.19, lng: BASE.lng });
let counter = 0;
const newEmail = () => `n${Date.now()}-${counter++}@notify-test.example`;

async function cleanup() {
  const ids = (await db.select({ id: users.id }).from(users).where(like(users.email, "%@notify-test.example"))).map(
    (u) => u.id,
  );
  if (ids.length) {
    await db.delete(donations).where(inArray(donations.donorId, ids));
    await db.delete(organizations).where(inArray(organizations.ownerUserId, ids));
  }
  await db.delete(users).where(like(users.email, "%@notify-test.example"));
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

async function donate(donor: Person, title = "Rice") {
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
  return created.body.donation.id as string;
}

/** What is in someone's bell, as short messages. */
async function bell(person: Person) {
  const res = await person.agent.get("/api/notifications");
  expect(res.status).toBe(200);
  return res.body as { unread: number; notifications: { id: string; type: string; message: string; link: string }[] };
}
const types = async (person: Person) => (await bell(person)).notifications.map((n) => n.type).sort();

describe("the bell", () => {
  it("needs a login", async () => {
    expect((await request(app).get("/api/notifications")).status).toBe(401);
    expect((await request(app).post("/api/notifications/read-all")).status).toBe(401);
  });

  it("starts empty", async () => {
    const me = await signUp("Quiet");
    expect(await bell(me)).toEqual({ unread: 0, notifications: [] });
  });

  it("lists newest first, and reading one removes it", async () => {
    const me = await signUp("Reader");
    await db.insert(notifications).values([
      { userId: me.id, type: "delivered", message: "older", link: "/donor", createdAt: new Date(Date.now() - 60_000) },
      { userId: me.id, type: "delivered", message: "newer", link: "/donor" },
    ]);
    const first = await bell(me);
    expect(first.unread).toBe(2);
    expect(first.notifications.map((n) => n.message)).toEqual(["newer", "older"]);

    expect((await me.agent.post(`/api/notifications/${first.notifications[0]!.id}/read`)).status).toBe(204);
    const after = await bell(me);
    expect(after.unread).toBe(1);
    expect(after.notifications.map((n) => n.message)).toEqual(["older"]);

    // Reading it again, or reading nonsense, is harmless.
    expect((await me.agent.post(`/api/notifications/${first.notifications[0]!.id}/read`)).status).toBe(204);
    expect((await me.agent.post("/api/notifications/not-an-id/read")).status).toBe(204);
  });

  it("read-all clears only my own", async () => {
    const me = await signUp("Me");
    const other = await signUp("Other");
    await db.insert(notifications).values([
      { userId: me.id, type: "delivered", message: "mine", link: "/donor" },
      { userId: other.id, type: "delivered", message: "theirs", link: "/donor" },
    ]);
    expect((await me.agent.post("/api/notifications/read-all")).status).toBe(204);
    expect((await bell(me)).unread).toBe(0);
    expect((await bell(other)).unread).toBe(1);
  });

  it("cannot remove someone else's notification", async () => {
    const me = await signUp("Me");
    const other = await signUp("Other");
    const [theirs] = await db
      .insert(notifications)
      .values({ userId: other.id, type: "delivered", message: "theirs", link: "/donor" })
      .returning();
    expect((await me.agent.post(`/api/notifications/${theirs!.id}/read`)).status).toBe(204);
    expect((await bell(other)).unread).toBe(1);
  });

  it("shows at most the newest 20 but counts them all, and hides ones older than 90 days", async () => {
    const me = await signUp("Busy");
    await db.insert(notifications).values([
      ...Array.from({ length: 25 }, (_, i) => ({
        userId: me.id,
        type: "delivered" as const,
        message: `n${i}`,
        link: "/donor",
        createdAt: new Date(Date.now() - i * 1000),
      })),
      {
        userId: me.id,
        type: "delivered" as const,
        message: "ancient",
        link: "/donor",
        createdAt: new Date(Date.now() - 91 * 86_400_000),
      },
    ]);
    const res = await bell(me);
    expect(res.unread).toBe(25);
    expect(res.notifications).toHaveLength(20);
    expect(res.notifications[0]!.message).toBe("n0");
  });
});

describe("what people are told", () => {
  it("follows a donation from request to delivery", async () => {
    const donor = await signUp("Dora Donor");
    const ngo = await makeNgo("Helpers Trust");
    const loser = await makeNgo("Other Trust");
    const vee = await makeVolunteer("Vee Volunteer", 1);
    const id = await donate(donor, "Veg biryani");

    // Two NGOs ask: the donor hears about both, nobody else hears anything.
    const asked = await ngo.agent.post("/api/requests").send({ donationId: id });
    await loser.agent.post("/api/requests").send({ donationId: id });
    const heard = (await bell(donor)).notifications;
    expect(heard.map((n) => n.type)).toEqual(["request_received", "request_received"]);
    expect(heard.map((n) => n.message).sort()).toEqual([
      "Helpers Trust asked for Veg biryani.",
      "Other Trust asked for Veg biryani.",
    ]);
    expect(heard[0]!.link).toBe("/donor");
    expect(await types(ngo)).toEqual([]);

    // The donor picks one: those asks are settled and the NGOs are told. Only the volunteer hears about the offer.
    await donor.agent.post(`/api/requests/${asked.body.request.id}/approve`);
    expect(await types(ngo)).toEqual(["request_approved"]);
    expect(await types(loser)).toEqual(["request_declined"]);
    expect(await types(donor)).toEqual([]);
    const job = (await bell(vee)).notifications;
    expect(job.map((n) => n.type)).toEqual(["pickup_assigned"]);
    expect(job[0]!.message).toMatch(/^New pickup offered: Veg biryani, \d\.\d km from you\.$/);
    expect(job[0]!.link).toBe("/volunteer");

    // The volunteer says yes: their offer is answered, and the donor and NGO hear who is coming.
    const assignmentId = (await vee.agent.get("/api/volunteer/me")).body.current.id as string;
    await vee.agent.post(`/api/volunteer/assignments/${assignmentId}/accept`);
    expect(await types(vee)).toEqual([]);
    expect(await types(donor)).toEqual(["volunteer_assigned"]);
    expect((await bell(donor)).notifications[0]!.message).toBe("Vee Volunteer will pick up Veg biryani.");
    expect(await types(ngo)).toEqual(["request_approved", "volunteer_assigned_ngo"]);

    // Picked up: the "someone is coming" notices are replaced.
    await vee.agent.post(`/api/volunteer/assignments/${assignmentId}/picked-up`);
    expect(await types(vee)).toEqual([]);
    expect(await types(donor)).toEqual(["picked_up"]);
    expect(await types(ngo)).toEqual(["picked_up", "request_approved"]);

    // Delivered: "picked up" is replaced by "delivered".
    await vee.agent.post(`/api/volunteer/assignments/${assignmentId}/delivered`);
    expect(await types(donor)).toEqual(["delivered"]);
    expect(await types(ngo)).toEqual(["delivered", "request_approved"]);
    expect((await bell(ngo)).notifications.find((n) => n.type === "delivered")!.message).toBe(
      "Veg biryani was delivered to you.",
    );
  });

  it("clears a request notice when the donor rejects it, and tells the NGO", async () => {
    const donor = await signUp("Donor");
    const ngo = await makeNgo("Helpers Trust");
    const id = await donate(donor);
    const asked = await ngo.agent.post("/api/requests").send({ donationId: id });
    expect(await types(donor)).toEqual(["request_received"]);

    await donor.agent.post(`/api/requests/${asked.body.request.id}/reject`);
    expect(await types(donor)).toEqual([]);
    expect(await types(ngo)).toEqual(["request_declined"]);
  });

  it("withdraws the 'someone is coming' notices when the volunteer declines, and tells the next one", async () => {
    const donor = await signUp("Donor");
    const ngo = await makeNgo("Helpers Trust");
    const first = await makeVolunteer("First Vee", 1);
    const second = await makeVolunteer("Second Vee", 5);
    const id = await donate(donor);
    const asked = await ngo.agent.post("/api/requests").send({ donationId: id });
    await donor.agent.post(`/api/requests/${asked.body.request.id}/approve`);
    expect(await types(first)).toEqual(["pickup_assigned"]);

    // The first volunteer accepts (so the donor and NGO hear), then cannot do it after all.
    const assignmentId = (await first.agent.get("/api/volunteer/me")).body.current.id as string;
    await first.agent.post(`/api/volunteer/assignments/${assignmentId}/accept`);
    expect(await types(donor)).toEqual(["volunteer_assigned"]);
    expect(await types(ngo)).toEqual(["request_approved", "volunteer_assigned_ngo"]);
    await first.agent.post(`/api/volunteer/assignments/${assignmentId}/decline`);

    expect(await types(first)).toEqual([]);
    expect(await types(second)).toEqual(["pickup_assigned"]);
    // The notices about the first volunteer are withdrawn, and nothing is said until the second accepts.
    expect(await types(donor)).toEqual([]);
    expect(await types(ngo)).toEqual(["request_approved"]);

    const secondId = (await second.agent.get("/api/volunteer/me")).body.current.id as string;
    await second.agent.post(`/api/volunteer/assignments/${secondId}/accept`);
    const donorBell = (await bell(donor)).notifications;
    expect(donorBell.map((n) => n.type)).toEqual(["volunteer_assigned"]);
    expect(donorBell[0]!.message).toBe("Second Vee will pick up Rice.");
  });

  it("tells admins about an application, clears it for all of them once decided, and tells the applicant", async () => {
    const adminA = await signUp("Admin A");
    const adminB = await signUp("Admin B");
    await db.insert(userRoles).values([
      { userId: adminA.id, role: "admin" },
      { userId: adminB.id, role: "admin" },
    ]);
    const applicant = await signUp("Anita Applicant");
    const sent = await applicant.agent.post("/api/applications/volunteer").send({
      phone: "+91 98765 43210",
      area: "Test area",
      lat: BASE.lat,
      lng: BASE.lng,
      vehicle: "bike",
    });
    expect(sent.status).toBe(201);

    // Admins may include a real one on this machine, so look at the test admins only.
    for (const admin of [adminA, adminB]) {
      const mine = (await bell(admin)).notifications.filter((n) => n.type === "application_waiting");
      expect(mine.map((n) => n.message)).toEqual(["Anita Applicant applied to be a volunteer."]);
      expect(mine[0]!.link).toBe("/admin");
    }
    expect(await types(applicant)).toEqual([]);

    await adminA.agent.post(`/api/admin/applications/${sent.body.application.id}/approve`);
    for (const admin of [adminA, adminB]) expect(await types(admin)).toEqual([]);
    const told = (await bell(applicant)).notifications;
    expect(told.map((n) => n.type)).toEqual(["application_decided"]);
    expect(told[0]!.message).toMatch(/approved/);
    expect(told[0]!.link).toBe("/volunteer");
  });

  it("tells the applicant why they were rejected", async () => {
    const admin = await signUp("Admin");
    await db.insert(userRoles).values({ userId: admin.id, role: "admin" });
    const applicant = await signUp("Anita");
    const sent = await applicant.agent.post("/api/applications/ngo").send({
      name: "Anita Aid",
      address: "1 Road",
      lat: BASE.lat,
      lng: BASE.lng,
      phone: "+91 98765 43210",
    });
    expect(sent.status).toBe(201);

    await admin.agent.post(`/api/admin/applications/${sent.body.application.id}/reject`).send({ reason: "Papers missing" });
    expect(await types(admin)).toEqual([]);
    const told = (await bell(applicant)).notifications;
    expect(told).toHaveLength(1);
    expect(told[0]!.message).toBe("Your NGO application was rejected: Papers missing");
    expect(told[0]!.link).toBe("/ngo");
  });

  it("does not tell people about their own actions", async () => {
    const donor = await signUp("Donor");
    await donate(donor);
    expect(await types(donor)).toEqual([]);
    // A donation never shows up in my own bell via a stray row.
    expect(await db.select().from(notifications).where(eq(notifications.userId, donor.id))).toEqual([]);
  });
});
