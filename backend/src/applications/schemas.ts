import { z } from "zod";
import { VEHICLE_TYPES } from "../db/schema.js";

/** A phone number as typed: a "+" and country code are welcome, letters are not. */
const phoneSchema = z
  .string("Enter a phone number.")
  .trim()
  .min(1, "Enter a phone number.")
  .max(30, "Use at most 30 characters.")
  .regex(/^[+\d\s()-]+$/, "Use only digits, spaces, + ( ) and -.");

/** What an NGO must tell us. Used when applying, and again when an admin approves. */
export const ngoDetailsSchema = z.object({
  name: z.string("Enter the NGO name.").trim().min(1, "Enter the NGO name.").max(150, "Use at most 150 characters."),
  address: z.string("Enter the address.").trim().min(1, "Enter the address.").max(300, "Use at most 300 characters."),
  lat: z.number("Enter the latitude.").min(-90, "Latitude is -90 to 90.").max(90, "Latitude is -90 to 90."),
  lng: z.number("Enter the longitude.").min(-180, "Longitude is -180 to 180.").max(180, "Longitude is -180 to 180."),
  phone: phoneSchema,
  registrationNumber: z
    .string()
    .trim()
    .max(100, "Use at most 100 characters.")
    .optional()
    .transform((value) => value || undefined),
});

/** What a volunteer must tell us. Used when applying, and again when an admin approves. */
export const volunteerDetailsSchema = z.object({
  phone: phoneSchema,
  area: z.string("Enter your area or city.").trim().min(1, "Enter your area or city.").max(100, "Use at most 100 characters."),
  lat: z.number("Enter the latitude.").min(-90, "Latitude is -90 to 90.").max(90, "Latitude is -90 to 90."),
  lng: z.number("Enter the longitude.").min(-180, "Longitude is -180 to 180.").max(180, "Longitude is -180 to 180."),
  vehicle: z.enum(VEHICLE_TYPES, "Choose how you will travel."),
  idNumber: z
    .string()
    .trim()
    .max(100, "Use at most 100 characters.")
    .optional()
    .transform((value) => value || undefined),
});

export const roleQuerySchema = z.object({ role: z.enum(["ngo", "volunteer"]) });
