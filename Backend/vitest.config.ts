
import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    exclude: ["**/node_modules/**", "**/dist/**"],

    // Prevent database integration suites from racing each other.
    fileParallelism: false,

    // Allow slower integration tests to complete.
    testTimeout: 15000,
    hookTimeout: 30000,
  },
});
