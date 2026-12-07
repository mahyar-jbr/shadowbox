/** Vite and Vitest settings for the web app. */
import basicSsl from "@vitejs/plugin-basic-ssl";
import react from "@vitejs/plugin-react";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

const repoRoot = fileURLToPath(new URL("..", import.meta.url));

export default defineConfig(({ mode }) => ({
  // `npm run dev:phone` serves HTTPS on the local network, because phones only allow the mic on secure pages.
  plugins: mode === "phone" ? [react(), basicSsl()] : [react()],
  // The app imports the shared API contract from ../api.
  server: { fs: { allow: [repoRoot] } },
  test: {
    environment: "jsdom",
    globals: true,
    restoreMocks: true,
  },
}));
