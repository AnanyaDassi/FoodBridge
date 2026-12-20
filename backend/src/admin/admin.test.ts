import { eq, like, sql } from "drizzle-orm";
import request from "supertest";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../app.js";
import { db, pool } from "../db/client.js";
import { organizations, roleApplications, userRoles, users, volunteerProfiles } from "../db/schema.js";

// Real local database. Test accounts use @admin-test.example; deleting a user also
// deletes their applications and roles.
const app = createApp();
const PASSWORD = "correct-horse-battery";
let counter = 0;
const newEmail = () => `a${Date.now()}-${counter++}@admin-test.example`;

async function cleanup() {
  const testUsers = await db.select({ id: users.id }).from(users).where(like(users.email, "%@admin-test.example"));
  for (const u of testUsers) await db.delete(organizations).where(eq(organizations.ownerUserId, u.id));
  await db.delete(users).where(like(users.email, "%@admin-test.example"));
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

async function signUp(name: string, makeAdmin = false) {
  const agent = request.agent(app);
  const res = await agent
    .post("/api/auth/register")
    .send({ name, email: newEmail(), password: PASSWORD, roles: ["donor"] });
  const id = res.body.user.id as string;
  if (makeAdmin) await db.insert(userRoles).values({ userId: id, role: "admin" });
  return { agent, id };
}

describe("GET /api/admin/applications", () => {
  it("needs a login (401) and the admin role (403)", async () => {
    expect((await request(app).get("/api/admin/applications")).status).toBe(401);
    const { agent } = await signUp("Not Admin");
    expect((await agent.get("/api/admin/applications")).status).toBe(403);
  });

  it("lists only pending applications, oldest first, with the applicant", async () => {
    const admin = await signUp("The Admin", true);
    const older = await signUp("Older Applicant");
    const newer = await signUp("Newer Applicant");
    const approved = await signUp("Approved Applicant");
    const volunteer = await signUp("Volunteer Applicant");

    const ngoDetails = (name: string) => ({ name, address: "1 Road", phone: "123" });
    await db.insert(roleApplications).values([
      { userId: newer.id, role: "ngo", details: ngoDetails("Newer NGO"), createdAt: new Date("2026-12-02") },
      { userId: older.id, role: "ngo", details: ngoDetails("Older NGO"), createdAt: new Date("2026-12-01") },
      {
        userId: approved.id,
        role: "ngo",
        status: "approved",
        details: ngoDetails("Approved NGO"),
        reviewedBy: admin.id,
        reviewedAt: new Date(),
      },
      { userId: volunteer.id, role: "volunteer", details: { phone: "999" } },
    ]);

    type Row = { details: { name: string }; applicant: { name: string; email: string } };
    const mine = (rows: Row[]) => rows.filter((a) => a.applicant.email.endsWith("@admin-test.example"));

    const ngos = await admin.agent.get("/api/admin/applications?role=ngo&pageSize=50");
    expect(ngos.status).toBe(200);
    expect(mine(ngos.body.applications).map((a) => a.details.name)).toEqual(["Older NGO", "Newer NGO"]);
    expect(mine(ngos.body.applications)[0]!.applicant).toMatchObject({ name: "Older Applicant" });

    const all = await admin.agent.get("/api/admin/applications?pageSize=50");
    expect(mine(all.body.applications)).toHaveLength(3); // two ngo + one volunteer, no approved one
  });

  it("rejects an unknown role filter", async () => {
    const admin = await signUp("The Admin", true);
    expect((await admin.agent.get("/api/admin/applications?role=donor")).status).toBe(400);
  });
});

const fullNgo = (name: string) => ({
  name,
  address: "1 Road",
  lat: 13.04,
  lng: 80.23,
  phone: "123",
  registrationNumber: "REG-1",
});

async function applyNgo(userId: string, details: Record<string, unknown> = fullNgo("Test NGO")) {
  const [row] = await db.insert(roleApplications).values({ userId, role: "ngo", details }).returning();
  return row!.id;
}

const fullVolunteer = { phone: "999", area: "Adyar", lat: 13.0, lng: 80.2, vehicle: "bike" };

async function applyVolunteer(userId: string, details: Record<string, unknown> = fullVolunteer) {
  const [row] = await db.insert(roleApplications).values({ userId, role: "volunteer", details }).returning();
  return row!.id;
}

describe("pagination", () => {
  it("returns one page at a time with the total", async () => {
    const admin = await signUp("The Admin", true);
    for (let i = 0; i < 3; i++) {
      const person = await signUp(`Applicant ${i}`);
      await applyNgo(person.id, fullNgo(`NGO ${i}`));
    }
    // Other test files run at the same time and add their own pending applications,
    // so check that the pages fit the total reported, not an exact number.
    const first = await admin.agent.get("/api/admin/applications?role=ngo&pageSize=2&page=1");
    expect(first.body).toMatchObject({ page: 1, pageSize: 2 });
    expect(first.body.total).toBeGreaterThanOrEqual(3);
    expect(first.body.applications).toHaveLength(2);

    const lastPage = Math.ceil(first.body.total / 2);
    const last = await admin.agent.get(`/api/admin/applications?role=ngo&pageSize=2&page=${lastPage}`);
    expect(last.body.applications.length).toBeGreaterThanOrEqual(1);
    expect(last.body.applications.length).toBeLessThanOrEqual(2);
    const beyond = await admin.agent.get("/api/admin/applications?role=ngo&pageSize=2&page=9999");
    expect(beyond.body.applications).toEqual([]);
    expect((await admin.agent.get("/api/admin/applications?pageSize=500")).status).toBe(400);
  });
});

describe("POST /api/admin/applications/:id/approve", () => {
  it("creates the organization, grants the role and records who approved", async () => {
    const admin = await signUp("The Admin", true);
    const person = await signUp("Applicant");
    const id = await applyNgo(person.id, fullNgo("Good NGO"));

    const res = await admin.agent.post(`/api/admin/applications/${id}/approve`);
    expect(res.status).toBe(200);

    const [org] = await db.select().from(organizations).where(eq(organizations.ownerUserId, person.id));
    expect(org).toMatchObject({ name: "Good NGO", phone: "123", registrationNumber: "REG-1" });

    const roles = await db.select().from(userRoles).where(eq(userRoles.userId, person.id));
    const ngoRole = roles.find((r) => r.role === "ngo");
    expect(ngoRole?.grantedBy).toBe(admin.id);

    const [application] = await db.select().from(roleApplications).where(eq(roleApplications.id, id));
    expect(application).toMatchObject({ status: "approved", reviewedBy: admin.id });
    expect(application!.reviewedAt).not.toBeNull();

    // They now work as an NGO, and the application has left the pending list.
    expect((await person.agent.get("/api/organizations/mine")).body.organization.name).toBe("Good NGO");
    const stillPending = await admin.agent.get("/api/admin/applications?pageSize=50");
    expect(stillPending.body.applications.some((a: { id: string }) => a.id === id)).toBe(false);
  });

  it("cannot be done twice, and non-admins cannot do it", async () => {
    const admin = await signUp("The Admin", true);
    const person = await signUp("Applicant");
    const id = await applyNgo(person.id);
    expect((await person.agent.post(`/api/admin/applications/${id}/approve`)).status).toBe(403);
    expect((await admin.agent.post(`/api/admin/applications/${id}/approve`)).status).toBe(200);
    expect((await admin.agent.post(`/api/admin/applications/${id}/approve`)).status).toBe(409);
    expect((await admin.agent.post(`/api/admin/applications/${id}/reject`).send({ reason: "late" })).status).toBe(409);
  });

  it("saves nothing when the details are incomplete", async () => {
    const admin = await signUp("The Admin", true);
    const person = await signUp("Applicant");
    const id = await applyNgo(person.id, { name: "No Location NGO" });

    const res = await admin.agent.post(`/api/admin/applications/${id}/approve`);
    expect(res.status).toBe(422);
    const [application] = await db.select().from(roleApplications).where(eq(roleApplications.id, id));
    expect(application!.status).toBe("pending"); // rolled back
    expect(await db.select().from(organizations).where(eq(organizations.ownerUserId, person.id))).toHaveLength(0);
    const roles = await db.select().from(userRoles).where(eq(userRoles.userId, person.id));
    expect(roles.map((r) => r.role)).toEqual(["donor"]);
  });

  it("refuses when the person already has an organization, and undoes everything", async () => {
    const admin = await signUp("The Admin", true);
    const person = await signUp("Applicant");
    await db.insert(organizations).values({ ownerUserId: person.id, name: "Existing", address: "x", lat: 1, lng: 1, phone: "1" });
    const id = await applyNgo(person.id);
    expect((await admin.agent.post(`/api/admin/applications/${id}/approve`)).status).toBe(409);
    const [application] = await db.select().from(roleApplications).where(eq(roleApplications.id, id));
    expect(application!.status).toBe("pending");
  });

  it("grants the volunteer role and creates the volunteer profile", async () => {
    const admin = await signUp("The Admin", true);
    const person = await signUp("Volunteer Person");
    const id = await applyVolunteer(person.id);

    expect((await admin.agent.post(`/api/admin/applications/${id}/approve`)).status).toBe(200);
    const roles = await db.select().from(userRoles).where(eq(userRoles.userId, person.id));
    expect(roles.map((r) => r.role).sort()).toEqual(["donor", "volunteer"]);
    expect(await db.select().from(organizations).where(eq(organizations.ownerUserId, person.id))).toHaveLength(0);

    const [profile] = await db.select().from(volunteerProfiles).where(eq(volunteerProfiles.userId, person.id));
    expect(profile).toMatchObject({ phone: "999", area: "Adyar", vehicle: "bike", idNumber: null });
  });

  it("saves nothing when the volunteer details are incomplete", async () => {
    const admin = await signUp("The Admin", true);
    const person = await signUp("Volunteer Person");
    const id = await applyVolunteer(person.id, { phone: "9" });

    expect((await admin.agent.post(`/api/admin/applications/${id}/approve`)).status).toBe(422);
    const [application] = await db.select().from(roleApplications).where(eq(roleApplications.id, id));
    expect(application!.status).toBe("pending");
    const roles = await db.select().from(userRoles).where(eq(userRoles.userId, person.id));
    expect(roles.map((r) => r.role)).toEqual(["donor"]);
    expect(await db.select().from(volunteerProfiles).where(eq(volunteerProfiles.userId, person.id))).toHaveLength(0);
  });

  it("answers 404 for an unknown or malformed id", async () => {
    const admin = await signUp("The Admin", true);
    expect((await admin.agent.post("/api/admin/applications/not-an-id/approve")).status).toBe(404);
    expect((await admin.agent.post("/api/admin/applications/11111111-1111-4111-8111-111111111111/approve")).status).toBe(404);
  });
});

describe("POST /api/admin/applications/:id/reject", () => {
  it("needs a reason, then records it", async () => {
    const admin = await signUp("The Admin", true);
    const person = await signUp("Applicant");
    const id = await applyNgo(person.id);

    expect((await admin.agent.post(`/api/admin/applications/${id}/reject`).send({ reason: "  " })).status).toBe(400);
    expect((await admin.agent.post(`/api/admin/applications/${id}/reject`).send({})).status).toBe(400);

    const res = await admin.agent.post(`/api/admin/applications/${id}/reject`).send({ reason: " Could not verify the registration " });
    expect(res.status).toBe(200);
    const [application] = await db.select().from(roleApplications).where(eq(roleApplications.id, id));
    expect(application).toMatchObject({
      status: "rejected",
      rejectionReason: "Could not verify the registration",
      reviewedBy: admin.id,
    });
    // No role and no organization were created.
    expect(await db.select().from(organizations).where(eq(organizations.ownerUserId, person.id))).toHaveLength(0);
  });

  it("lets a rejected person apply again", async () => {
    const admin = await signUp("The Admin", true);
    const person = await signUp("Applicant");
    const id = await applyNgo(person.id);
    await admin.agent.post(`/api/admin/applications/${id}/reject`).send({ reason: "Incomplete" });
    await expect(applyNgo(person.id)).resolves.toBeTruthy(); // a new pending one is allowed
  });
});
