import type { Response } from "express";
import { z } from "zod";

/** Answer 400 with one message per field, e.g. { fields: { email: "Enter a valid email address." } }. */
export function badRequest(res: Response, error: z.ZodError) {
  const fields: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = String(issue.path[0] ?? "form");
    fields[key] ??= issue.message;
  }
  res.status(400).json({ error: "Please fix the highlighted fields.", fields });
}

/** Thrown inside a transaction to undo everything and answer with this status and message. */
export class Refusal extends Error {
  constructor(
    public readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

/** Finished items are listed a page at a time. */
export const pageQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(10),
});
