import { z } from "zod";

export const createRequestSchema = z.object({
  donationId: z.uuid("Choose a donation."),
});

/** Ids in the URL. A malformed one is "not found", not an error page. */
export const idSchema = z.uuid();

/** The donor's list of requests for one donation is shown a page at a time. */
export const byDonationQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(20).default(5),
});
