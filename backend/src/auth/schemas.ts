import { z } from "zod";

export const MIN_PASSWORD_LENGTH = 12;
// argon2 on a huge input is slow, so cap it.
const MAX_PASSWORD_LENGTH = 128;

// Admins are never self-assigned, so they are not accepted at sign-up.
export const SIGNUP_ROLES = ["donor", "ngo", "volunteer"] as const;

const email = z
  .string()
  .trim()
  .toLowerCase()
  .pipe(z.email("Enter a valid email address."));

export const registerSchema = z.object({
  name: z.string().trim().min(1, "Enter your name.").max(100, "That name is too long."),
  email,
  password: z
    .string()
    .min(MIN_PASSWORD_LENGTH, `Use at least ${MIN_PASSWORD_LENGTH} characters.`)
    .max(MAX_PASSWORD_LENGTH, "That password is too long."),
  roles: z
    .array(z.enum(SIGNUP_ROLES))
    .min(1, "Choose at least one role.")
    .transform((roles) => [...new Set(roles)]),
});

export const loginSchema = z.object({
  email,
  password: z.string().min(1, "Enter your password.").max(MAX_PASSWORD_LENGTH),
});

/** What a person can change about their account. */
export const updateAccountSchema = registerSchema.pick({ name: true });
