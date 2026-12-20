import type { Response } from "express";
import type { z } from "zod";

/** Answer 400 with one message per field, e.g. { fields: { email: "Enter a valid email address." } }. */
export function badRequest(res: Response, error: z.ZodError) {
  const fields: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = String(issue.path[0] ?? "form");
    fields[key] ??= issue.message;
  }
  res.status(400).json({ error: "Please fix the highlighted fields.", fields });
}

/** True when the database refused a duplicate (a unique index was broken). */
export function isUniqueViolation(err: unknown): boolean {
  const e = err as { code?: string; cause?: { code?: string } };
  return e?.code === "23505" || e?.cause?.code === "23505";
}
