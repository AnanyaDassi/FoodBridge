import { and, eq, inArray, like, sql } from "drizzle-orm";
import request from "supertest";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "./app.js";
import { db, pool } from "./db/client.js";
import { notifications, organizations, roleApplications, userRoles, users, volunteerProfiles } from "./db/schema.js";

// Real local database. Test accounts use @settings-test.example.
const app = createApp();
const PASSWORD = "correct-horse-battery";
let counter = 0;
const newEmail = () => `s${Date.now()}-${counter++}@settings-test.example`;

async function cleanup() {
  const ids = (await db.select({ id: users.id }).from(users).where(like(users.email, "%@settings-test.example"))).map(
    (u) => u.id,
  );
  if (ids.length) await db.delete(organizations).where(inArray(organizations.ownerUserId, ids));
  await db.delete(users).where(like(users.email, "%@settings-test.example"));
  // Change requests alert every admin, including real ones. Remove alerts whose request is gone.
  await db.execute(
    sql`delete from notifications where type = 'application_waiting'
        and ref_id not in (select id from role_applications)`,
  );
}

beforeEach(cleanup);
afterAll(async () => {
  await cleanup();
  await pool.end();
});

async function signUp(name = "Sam Settings") {
  const agent = request.agent(app);
  const email = newEmail();
  const res = await agent.post("/api/auth/register").send({ name, email, password: PASSWORD, roles: ["donor"] });
  return { agent, id: res.body.user.id as string, email };
}

const ngoBody = {
  name: "New Name Trust",
  address: "2 New Road",
  lat: 12.5,
  lng: 77.5,
  phone: "+91 98765 43210",
  registrationNumber: "REG-1",
};
const volunteerBody = { phone: "+91 98765 43210", area: "New Area", lat: 12.5, lng: 77.5, vehicle: "car", idNumber: "ID-1" };

describe("PATCH /api/auth/me (name)", () => {
  it("needs a login", async () => {
    expect((await request(app).patch("/api/auth/me").send({ name: "X" })).status).toBe(401);
  });

  it("changes the name only", async () => {
    const me = await signUp("Old Name");
    const res = await me.agent.patch("/api/auth/me").send({ name: "  New Name  ", email: "hacker@settings-test.example", roles: ["admin"] });
    expect(res.status).toBe(200);
    expect(res.body.user).toMatchObject({ name: "New Name", email: me.email, roles: ["donor"] });
    expect((await me.agent.get("/api/auth/me")).body.user.name).toBe("New Name");
  });

  it("refuses an empty or too long name", async () => {
    const me = await signUp();
    expect((await me.agent.patch("/api/auth/me").send({ name: "   " })).status).toBe(400);
    expect((await me.agent.patch("/api/auth/me").send({ name: "x".repeat(101) })).status).toBe(400);
    expect((await me.agent.patch("/api/auth/me").send({})).status).toBe(400);
  });
});


async function makeAdmin() {
  const admin = await signUp("Admin");
  await db.insert(userRoles).values({ userId: admin.id, role: "admin" });
  return admin;
}
const waitingFor = async (adminId: string) =>
  (await db.select().from(notifications).where(and(eq(notifications.userId, adminId), eq(notifications.type, "application_waiting"))));

describe("PUT /api/organizations/mine", () => {
  async function makeNgo() {
    const me = await signUp();
    await db.insert(userRoles).values({ userId: me.id, role: "ngo" });
    await db.insert(organizations).values({
      ownerUserId: me.id,
      name: "Old Trust",
      address: "1 Old Road",
      lat: 1,
      lng: 1,
      phone: "+91 90000 00000",
    });
    return me;
  }
  const sameButMoved = { ...ngoBody, name: "Old Trust", address: "1 Old Road", phone: "+91 90000 00000", lat: 1, lng: 1 };

  it("is for NGOs only", async () => {
    expect((await request(app).put("/api/organizations/mine").send(ngoBody)).status).toBe(401);
    const donor = await signUp();
    expect((await donor.agent.put("/api/organizations/mine").send(ngoBody)).status).toBe(403);
  });

  it("changes the registration number at once, with nothing to approve", async () => {
    const ngo = await makeNgo();
    const admin = await makeAdmin();
    const res = await ngo.agent.put("/api/organizations/mine").send(sameButMoved);
    expect(res.status).toBe(200);
    expect(res.body.organization).toMatchObject({ lat: 1, lng: 1, registrationNumber: "REG-1", name: "Old Trust" });
    expect(res.body.pendingChange).toBeNull();
    expect(await waitingFor(admin.id)).toHaveLength(0);

    const cleared = await ngo.agent.put("/api/organizations/mine").send({ ...sameButMoved, registrationNumber: "" });
    expect(cleared.body.organization.registrationNumber).toBeNull();
  });

  it("holds a new location for approval too, as part of the address", async () => {
    const ngo = await makeNgo();
    const res = await ngo.agent.put("/api/organizations/mine").send({ ...sameButMoved, lat: 12.5 });
    expect(res.body.organization).toMatchObject({ lat: 1, lng: 1 });
    expect(res.body.pendingChange).toMatchObject({ lat: 12.5, lng: 1, name: "Old Trust" });
    const lng = await ngo.agent.put("/api/organizations/mine").send({ ...sameButMoved, lng: 77.5 });
    expect(lng.body.pendingChange).toMatchObject({ lat: 1, lng: 77.5 });
  });

  it("holds a new name, address or phone for approval, and tells the admins once", async () => {
    const ngo = await makeNgo();
    const admin = await makeAdmin();
    const res = await ngo.agent.put("/api/organizations/mine").send(ngoBody);
    expect(res.status).toBe(200);
    // Still the old ones; only the registration number moved.
    expect(res.body.organization).toMatchObject({ name: "Old Trust", address: "1 Old Road", phone: "+91 90000 00000", lat: 1, lng: 1, registrationNumber: "REG-1" });
    expect(res.body.pendingChange).toMatchObject({ name: "New Name Trust", address: "2 New Road", phone: "+91 98765 43210", lat: 12.5, lng: 77.5 });
    expect((await ngo.agent.get("/api/organizations/mine")).body.pendingChange.name).toBe("New Name Trust");

    const told = await waitingFor(admin.id);
    expect(told).toHaveLength(1);
    expect(told[0]!.message).toMatch(/wants to change their NGO name, address, location or phone/);

    // Asking again replaces the waiting request instead of adding another.
    const again = await ngo.agent.put("/api/organizations/mine").send({ ...ngoBody, name: "Newer Trust" });
    expect(again.body.pendingChange.name).toBe("Newer Trust");
    expect(await db.select().from(roleApplications).where(and(eq(roleApplications.userId, ngo.id), eq(roleApplications.isChange, true)))).toHaveLength(1);
    expect(await waitingFor(admin.id)).toHaveLength(1);
  });

  it("withdraws the request when the old details are put back", async () => {
    const ngo = await makeNgo();
    const admin = await makeAdmin();
    await ngo.agent.put("/api/organizations/mine").send(ngoBody);
    const back = await ngo.agent.put("/api/organizations/mine").send(sameButMoved);
    expect(back.body.pendingChange).toBeNull();
    expect(await db.select().from(roleApplications).where(eq(roleApplications.userId, ngo.id))).toHaveLength(0);
    expect(await waitingFor(admin.id)).toHaveLength(0);
  });

  it("checks the details like the application does", async () => {
    const ngo = await makeNgo();
    for (const bad of [
      { ...ngoBody, name: "" },
      { ...ngoBody, phone: "call me" },
      { ...ngoBody, lat: 91 },
      { ...ngoBody, lng: -181 },
    ]) {
      expect((await ngo.agent.put("/api/organizations/mine").send(bad)).status).toBe(400);
    }
    expect((await ngo.agent.get("/api/organizations/mine")).body.organization.name).toBe("Old Trust");
  });

  it("only ever changes my own organization", async () => {
    const mine = await makeNgo();
    const other = await makeNgo();
    await mine.agent.put("/api/organizations/mine").send(ngoBody);
    const [untouched] = await db.select().from(organizations).where(eq(organizations.ownerUserId, other.id));
    expect(untouched!.lat).toBe(1);
    expect((await mine.agent.get("/api/organizations/mine")).body.organization.lat).toBe(1);
    expect((await other.agent.get("/api/organizations/mine")).body.pendingChange).toBeNull();
  });

  it("is applied when an admin approves, and the admin sees what it was", async () => {
    const ngo = await makeNgo();
    const admin = await makeAdmin();
    await ngo.agent.put("/api/organizations/mine").send(ngoBody);

    const list = await admin.agent.get("/api/admin/applications?role=ngo&pageSize=50");
    const item = list.body.applications.find((a: { applicant: { id: string } }) => a.applicant.id === ngo.id);
    expect(item).toMatchObject({
      isChange: true,
      current: { name: "Old Trust", address: "1 Old Road", lat: 1, lng: 1, phone: "+91 90000 00000" },
      details: { name: "New Name Trust" },
    });

    expect((await admin.agent.post(`/api/admin/applications/${item.id}/approve`)).status).toBe(200);
    const after = await ngo.agent.get("/api/organizations/mine");
    expect(after.body.organization).toMatchObject({ name: "New Name Trust", address: "2 New Road", phone: "+91 98765 43210", lat: 12.5, lng: 77.5 });
    expect(after.body.pendingChange).toBeNull();
    expect(await waitingFor(admin.id)).toHaveLength(0);

    const told = await ngo.agent.get("/api/notifications");
    expect(told.body.notifications.map((n: { message: string }) => n.message)).toEqual([
      "Your change to your NGO details was approved.",
    ]);
    expect(told.body.notifications[0].link).toBe("/settings");
  });

  it("keeps the old details when an admin rejects, and says why", async () => {
    const ngo = await makeNgo();
    const admin = await makeAdmin();
    await ngo.agent.put("/api/organizations/mine").send(ngoBody);
    const [row] = await db.select().from(roleApplications).where(eq(roleApplications.userId, ngo.id));

    expect((await admin.agent.post(`/api/admin/applications/${row!.id}/reject`).send({ reason: "Name does not match papers" })).status).toBe(200);
    const after = await ngo.agent.get("/api/organizations/mine");
    expect(after.body.organization.name).toBe("Old Trust");
    expect(after.body.pendingChange).toBeNull();
    const told = await ngo.agent.get("/api/notifications");
    expect(told.body.notifications[0].message).toBe("Your change to your NGO details was rejected: Name does not match papers");
  });
});

describe("/api/volunteer/profile", () => {
  async function makeVolunteer() {
    const me = await signUp();
    await db.insert(userRoles).values({ userId: me.id, role: "volunteer" });
    await db.insert(volunteerProfiles).values({
      userId: me.id,
      phone: "+91 90000 00000",
      area: "Old Area",
      lat: 1,
      lng: 1,
      vehicle: "bike",
      available: true,
    });
    return me;
  }
  const samePhone = { ...volunteerBody, phone: "+91 90000 00000" };

  it("is for volunteers only", async () => {
    expect((await request(app).get("/api/volunteer/profile")).status).toBe(401);
    const donor = await signUp();
    expect((await donor.agent.get("/api/volunteer/profile")).status).toBe(403);
    expect((await donor.agent.put("/api/volunteer/profile").send(volunteerBody)).status).toBe(403);
  });

  it("shows everything I gave, including location", async () => {
    const v = await makeVolunteer();
    const res = await v.agent.get("/api/volunteer/profile");
    expect(res.body.profile).toEqual({
      phone: "+91 90000 00000",
      area: "Old Area",
      lat: 1,
      lng: 1,
      vehicle: "bike",
      idNumber: null,
    });
    expect(res.body.pendingChange).toBeNull();
  });

  it("changes everything but the phone at once, and not availability", async () => {
    const v = await makeVolunteer();
    const admin = await makeAdmin();
    const res = await v.agent.put("/api/volunteer/profile").send(samePhone);
    expect(res.status).toBe(200);
    expect(res.body.profile).toEqual(samePhone);
    expect(res.body.pendingChange).toBeNull();
    expect(await waitingFor(admin.id)).toHaveLength(0);
    expect((await v.agent.get("/api/volunteer/me")).body.profile).toMatchObject({ available: true, area: "New Area", vehicle: "car" });
    const cleared = await v.agent.put("/api/volunteer/profile").send({ ...samePhone, idNumber: "" });
    expect(cleared.body.profile.idNumber).toBeNull();
  });

  it("holds a new phone number for approval, and keeps the old one meanwhile", async () => {
    const v = await makeVolunteer();
    const admin = await makeAdmin();
    const res = await v.agent.put("/api/volunteer/profile").send(volunteerBody);
    expect(res.body.profile.phone).toBe("+91 90000 00000");
    expect(res.body.profile.area).toBe("New Area");
    expect(res.body.pendingChange).toMatchObject({ phone: "+91 98765 43210" });
    expect((await v.agent.get("/api/volunteer/me")).body.profile.phone).toBe("+91 90000 00000");

    const told = await waitingFor(admin.id);
    expect(told).toHaveLength(1);
    expect(told[0]!.message).toMatch(/wants to change their volunteer phone number/);

    // Putting the old number back withdraws it.
    const back = await v.agent.put("/api/volunteer/profile").send(samePhone);
    expect(back.body.pendingChange).toBeNull();
    expect(await waitingFor(admin.id)).toHaveLength(0);
  });

  it("is applied when an admin approves", async () => {
    const v = await makeVolunteer();
    const admin = await makeAdmin();
    await v.agent.put("/api/volunteer/profile").send(volunteerBody);
    const list = await admin.agent.get("/api/admin/applications?role=volunteer&pageSize=50");
    const item = list.body.applications.find((a: { applicant: { id: string } }) => a.applicant.id === v.id);
    expect(item).toMatchObject({ isChange: true, current: { phone: "+91 90000 00000" } });

    expect((await admin.agent.post(`/api/admin/applications/${item.id}/approve`)).status).toBe(200);
    const after = await v.agent.get("/api/volunteer/profile");
    expect(after.body.profile.phone).toBe("+91 98765 43210");
    expect(after.body.pendingChange).toBeNull();
    expect((await v.agent.get("/api/notifications")).body.notifications[0].message).toBe(
      "Your change to your phone number was approved.",
    );
  });

  it("checks the details like the application does", async () => {
    const v = await makeVolunteer();
    for (const bad of [
      { ...volunteerBody, phone: "" },
      { ...volunteerBody, area: "" },
      { ...volunteerBody, vehicle: "rocket" },
      { ...volunteerBody, lat: 100 },
    ]) {
      expect((await v.agent.put("/api/volunteer/profile").send(bad)).status).toBe(400);
    }
    expect((await v.agent.get("/api/volunteer/profile")).body.profile.area).toBe("Old Area");
  });
});
