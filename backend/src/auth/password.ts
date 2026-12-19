import { hash, verify } from "@node-rs/argon2";

/** Sign-up: turn the typed password into the string we store. Random salt is built in. */
export function hashPassword(password: string): Promise<string> {
  return hash(password); // argon2id with safe defaults
}

/** Login: does the typed password match the stored hash? */
export async function verifyPassword(stored: string, typed: string): Promise<boolean> {
  try {
    return await verify(stored, typed);
  } catch {
    return false; // a malformed hash counts as "wrong password", not a crash
  }
}
