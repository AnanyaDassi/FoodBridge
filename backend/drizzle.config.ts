import { defineConfig } from "drizzle-kit";

try {
  process.loadEnvFile(".env");
} catch {
  // rely on real environment variables
}

export default defineConfig({
  dialect: "postgresql",
  schema: "./src/db/schema.ts",
  out: "./drizzle", // generated SQL migration files, committed to git
  dbCredentials: { url: process.env.DATABASE_URL ?? "" },
});
