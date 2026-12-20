import { z } from "zod";

export const rejectSchema = z.object({
  reason: z.string("Enter a reason.").trim().min(1, "Enter a reason.").max(500, "Use at most 500 characters."),
});

export const listQuerySchema = z.object({
  role: z.enum(["ngo", "volunteer"]).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(10),
});
