// Load backend/.env into process.env (Node built-in, no extra library).
// Import this file first in any entry point that needs configuration.
// A missing file is fine: real environment variables still work (e.g. in production).
try {
  process.loadEnvFile(new URL("../.env", import.meta.url));
} catch {
  // no .env file
}
