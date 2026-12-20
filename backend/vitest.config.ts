import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    // The tests share one real database. Parallel files could delete each other's accounts
    // or compete for the same waiting donations, so they run one after another.
    fileParallelism: false,
  },
});
