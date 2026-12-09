import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  test: {
    environment: "node",
    include: ["tests/**/*.test.{ts,tsx}"],
    // No network, no database, no real API key: everything external is mocked.
    env: { ANTHROPIC_API_KEY: "test-key", SESSION_SECRET: "test-secret-test-secret-test-secret-0000" },
  },
});
