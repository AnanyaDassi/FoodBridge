import { z } from "zod";
import { FOOD_CATEGORIES, QUANTITY_UNITS } from "../db/schema.js";

export const createDonationSchema = z.object({
  title: z.string("Enter a title.").trim().min(1, "Enter a title.").max(100, "Use at most 100 characters."),
  notes: z
    .string()
    .trim()
    .max(500, "Use at most 500 characters.")
    .optional()
    .transform((value) => value || undefined),
  category: z.enum(FOOD_CATEGORIES, "Choose a category."),
  quantity: z
    .number("Enter a quantity.")
    .positive("Quantity must be more than 0.")
    .max(100000, "That quantity is too large."),
  unit: z.enum(QUANTITY_UNITS, "Choose a unit."),
  expiresAt: z.coerce
    .date("Enter a valid date and time.")
    .refine((date) => date.getTime() > Date.now(), "The expiry time must be in the future."),
  pickupAddress: z
    .string("Enter the pickup address.")
    .trim()
    .min(1, "Enter the pickup address.")
    .max(300, "Use at most 300 characters."),
  pickupLat: z.number("Enter the latitude.").min(-90, "Latitude is -90 to 90.").max(90, "Latitude is -90 to 90."),
  pickupLng: z
    .number("Enter the longitude.")
    .min(-180, "Longitude is -180 to 180.")
    .max(180, "Longitude is -180 to 180."),
});

/**
 * What an NGO can narrow the available list by. Anything left out is not filtered,
 * so with no maxKm the NGO sees donations at every distance.
 */
export const availableQuerySchema = z.object({
  category: z.enum(FOOD_CATEGORIES).optional(),
  maxKm: z.coerce.number().positive().max(20000).optional(),
  maxHours: z.coerce.number().positive().max(24 * 365).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(10),
});
