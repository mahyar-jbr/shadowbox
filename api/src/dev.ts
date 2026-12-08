// Runs the API with plain Node on http://localhost:8787 (no Docker, no AWS).
// Point it at the local Gen 3 backend with AMPLIFY_BACKEND_URL=http://localhost:3001.
import { serve } from "@hono/node-server";
import { createApp, envFromProcess } from "./app.ts";

const port = Number(process.env.PORT ?? 8787);
serve({ fetch: createApp(envFromProcess()).fetch, port });
console.log(`Shadowbox API on http://localhost:${port}`);
