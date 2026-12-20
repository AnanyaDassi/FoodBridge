import { eq, like, sql } from "drizzle-orm";
import request from "supertest";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../app.js";
import { db, pool } from "../db/client.js";
import { organizations, roleApplications, userRoles, users } from "../db/schema.js";

// Real local database. Test accounts use @apply-test.example; deleting a user also
// deletes their applications and roles.
const app = createApp();
const PASSWORD = "correct-horse-battery";
let counter = 0;
const newEmail = () => `p${Date.now()}-${counter++}@apply-test.example`;

async function cleanup() {
  const testUsers = await db.select({ id: users.id }).from(users).where(like(users.email, "%@apply-test.example"));
  for (const u of testUsers) await db.delete(organizations).where(eq(organizations.ownerUserId, u.id));
  await db.delete(users).where(like(users.email, "%@apply-test.example"));
  // New applications alert every admin, including real ones. Remove the alerts whose application is gone.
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

async function signUp(name = "Applicant") {
  const agent = request.agent(app);
  const res = await agent
    .post("/api/auth/register")
    .send({ name, email: newEmail(), password: PASSWORD, roles: ["donor"] });
  return { agent, id: res.body.user.id as string };
}

const ngo = (overrides: Record<string, unknown> = {}) => ({
  name: "  Hope Trust ",
  address: "1 Test Road",
  lat: 13.04,
  lng: 80.23,
  phone: "123",
  registrationNumber: "",
  ...overrides,
});

describe("POST /api/applications/ngo", () => {
  it("needs a login", async () => {
    expect((await request(app).post("/api/applications/ngo").send(ngo())).status).toBe(401);
  });

  it("saves a pending application and does NOT give the role", async () => {
    const { agent, id } = await signUp();
    const res = await agent.post("/api/applications/ngo").send(ngo());
    expect(res.status).toBe(201);
    expect(res.body.application).toMatchObject({ role: "ngo", status: "pending", rejectionReason: null });
    expect(res.body.application.details).toMatchObject({ name: "Hope Trust", phone: "123" });
    expect(res.body.application.details.registrationNumber).toBeUndefined(); // empty means not given

    const roles = await db.select().from(userRoles).where(eq(userRoles.userId, id));
    expect(roles.map((r) => r.role)).toEqual(["donor"]);
    expect(await db.select().from(organizations).where(eq(organizations.ownerUserId, id))).toHaveLength(0);
  });

  it("rejects missing or invalid details with per-field messages, saving nothing", async () => {
    const { agent, id } = await signUp();
    const res = await agent.post("/api/applications/ngo").send(ngo({ name: " ", phone: undefined, lat: 99 }));
    expect(res.status).toBe(400);
    expect(Object.keys(res.body.fields).sort()).toEqual(["lat", "name", "phone"]);
    expect(await db.select().from(roleApplications).where(eq(roleApplications.userId, id))).toHaveLength(0);
  });

  it("accepts a phone with a country code, but not letters", async () => {
    const { agent } = await signUp();
    const bad = await agent.post("/api/applications/ngo").send(ngo({ phone: "call me" }));
    expect(bad.status).toBe(400);
    expect(Object.keys(bad.body.fields)).toEqual(["phone"]);
    const good = await agent.post("/api/applications/ngo").send(ngo({ phone: "+91 98765 43210" }));
    expect(good.status).toBe(201);
    expect(good.body.application.details.phone).toBe("+91 98765 43210");
  });

  it("allows only one waiting application at a time", async () => {
    const { agent } = await signUp();
    expect((await agent.post("/api/applications/ngo").send(ngo())).status).toBe(201);
    const again = await agent.post("/api/applications/ngo").send(ngo());
    expect(again.status).toBe(409);
  });

  it("refuses someone who is already an NGO", async () => {
    const { agent, id } = await signUp();
    await db.insert(userRoles).values({ userId: id, role: "ngo" });
    expect((await agent.post("/api/applications/ngo").send(ngo())).status).toBe(409);
  });

  it("lets a rejected person apply again", async () => {
    const { agent, id } = await signUp();
    await db.insert(roleApplications).values({
      userId: id,
      role: "ngo",
      status: "rejected",
      details: {},
      reviewedAt: new Date(),
      rejectionReason: "Incomplete",
    });
    expect((await agent.post("/api/applications/ngo").send(ngo())).status).toBe(201);
  });
});

const volunteer = (overrides: Record<string, unknown> = {}) => ({
  phone: " 98765 ",
  area: "Adyar",
  lat: 13.0,
  lng: 80.2,
  vehicle: "bike",
  idNumber: "",
  ...overrides,
});

describe("POST /api/applications/volunteer", () => {
  it("needs a login", async () => {
    expect((await request(app).post("/api/applications/volunteer").send(volunteer())).status).toBe(401);
  });

  it("saves a pending application and does NOT give the role", async () => {
    const { agent, id } = await signUp();
    const res = await agent.post("/api/applications/volunteer").send(volunteer());
    expect(res.status).toBe(201);
    expect(res.body.application).toMatchObject({ role: "volunteer", status: "pending" });
    expect(res.body.application.details).toMatchObject({ phone: "98765", area: "Adyar", vehicle: "bike" });
    expect(res.body.application.details.idNumber).toBeUndefined(); // empty means not given

    const roles = await db.select().from(userRoles).where(eq(userRoles.userId, id));
    expect(roles.map((r) => r.role)).toEqual(["donor"]);
  });

  it("rejects missing or invalid details with per-field messages, saving nothing", async () => {
    const { agent, id } = await signUp();
    const res = await agent
      .post("/api/applications/volunteer")
      .send(volunteer({ phone: " ", area: undefined, vehicle: "rocket", lng: 200 }));
    expect(res.status).toBe(400);
    expect(Object.keys(res.body.fields).sort()).toEqual(["area", "lng", "phone", "vehicle"]);
    expect(await db.select().from(roleApplications).where(eq(roleApplications.userId, id))).toHaveLength(0);
  });

  it("allows only one waiting application, and not for someone already a volunteer", async () => {
    const { agent, id } = await signUp();
    expect((await agent.post("/api/applications/volunteer").send(volunteer())).status).toBe(201);
    expect((await agent.post("/api/applications/volunteer").send(volunteer())).status).toBe(409);

    const other = await signUp("Already Volunteer");
    await db.insert(userRoles).values({ userId: other.id, role: "volunteer" });
    expect((await other.agent.post("/api/applications/volunteer").send(volunteer())).status).toBe(409);
    expect(id).not.toBe(other.id);
  });

  it("lets a rejected person apply again, and keeps NGO and volunteer applications apart", async () => {
    const { agent, id } = await signUp();
    await db.insert(roleApplications).values({
      userId: id,
      role: "volunteer",
      status: "rejected",
      details: {},
      reviewedAt: new Date(),
      rejectionReason: "Incomplete",
    });
    expect((await agent.post("/api/applications/volunteer").send(volunteer())).status).toBe(201);
    // A waiting volunteer application does not block applying as an NGO.
    expect((await agent.post("/api/applications/ngo").send(ngo())).status).toBe(201);

    const mine = (await agent.get("/api/applications/mine?role=volunteer")).body.application;
    expect(mine).toMatchObject({ role: "volunteer", status: "pending" });
  });
});

describe("GET /api/applications/mine", () => {
  it("is null before applying, then returns the latest application", async () => {
    const { agent, id } = await signUp();
    expect((await agent.get("/api/applications/mine?role=ngo")).body.application).toBeNull();

    await db.insert(roleApplications).values({
      userId: id,
      role: "ngo",
      status: "rejected",
      details: ngo(),
      reviewedAt: new Date(),
      rejectionReason: "No registration id",
      createdAt: new Date("2026-01-01"),
    });
    await agent.post("/api/applications/ngo").send(ngo({ name: "Second Try" }));

    const mine = (await agent.get("/api/applications/mine?role=ngo")).body.application;
    expect(mine).toMatchObject({ status: "pending" });
    expect(mine.details.name).toBe("Second Try");
  });

  it("shows a rejected person the reason, but never someone else's application", async () => {
    const a = await signUp("Person A");
    const b = await signUp("Person B");
    await db.insert(roleApplications).values({
      userId: a.id,
      role: "ngo",
      status: "rejected",
      details: ngo(),
      reviewedAt: new Date(),
      rejectionReason: "No registration id",
    });
    expect((await a.agent.get("/api/applications/mine?role=ngo")).body.application).toMatchObject({
      status: "rejected",
      rejectionReason: "No registration id",
    });
    expect((await b.agent.get("/api/applications/mine?role=ngo")).body.application).toBeNull();
  });

  it("needs a login and a valid role", async () => {
    expect((await request(app).get("/api/applications/mine?role=ngo")).status).toBe(401);
    const { agent } = await signUp();
    expect((await agent.get("/api/applications/mine?role=admin")).status).toBe(400);
    expect((await agent.get("/api/applications/mine")).status).toBe(400);
  });
});

describe("an application becomes visible to the admin", () => {
  it("shows up in the admin's pending list", async () => {
    const { agent } = await signUp("Pending Person");
    await agent.post("/api/applications/ngo").send(ngo({ name: "Visible NGO" }));
    const admin = await signUp("The Admin");
    await db.insert(userRoles).values({ userId: admin.id, role: "admin" });

    const list = await admin.agent.get("/api/admin/applications?role=ngo&pageSize=50");
    const found = list.body.applications.find((a: { details: { name: string } }) => a.details.name === "Visible NGO");
    expect(found).toBeTruthy();

    // ...and the admin can approve it end to end.
    expect((await admin.agent.post(`/api/admin/applications/${found.id}/approve`)).status).toBe(200);
    expect((await agent.get("/api/organizations/mine")).body.organization.name).toBe("Visible NGO");

  });
});
