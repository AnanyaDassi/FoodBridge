import { drizzle } from "drizzle-orm/node-postgres";
import pg from "pg";
import * as schema from "./schema.js";

const connectionString = process.env.DATABASE_URL;
if (!connectionString) {
  throw new Error("DATABASE_URL is not set. Copy .env.example to backend/.env and fill it in.");
}

// A pool keeps a few connections open and reuses them, instead of opening one per request.
export const pool = new pg.Pool({ connectionString });
export const db = drizzle(pool, { schema });
