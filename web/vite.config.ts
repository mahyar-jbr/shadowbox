import react from "@vitejs/plugin-react";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

const repoRoot = fileURLToPath(new URL("..", import.meta.url));

export default defineConfig({
  plugins: [react()],
  // The app imports the shared API contract from ../api.
  server: { fs: { allow: [repoRoot] } },
  test: {
    environment: "jsdom",
    globals: true,
    restoreMocks: true,
  },
});
