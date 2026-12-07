// Bundles the two Lambda entry points into api/dist, with everything they import
// (the AI module and the contract included), for `sam deploy`.
import { build } from "esbuild";

await build({
  entryPoints: { lambda: "src/lambda.ts", nightly: "src/nightly.ts" },
  outdir: "dist",
  bundle: true,
  platform: "node",
  target: "node22",
  format: "esm",
  outExtension: { ".js": ".mjs" },
  minify: true,
  sourcemap: true,
  // Some dependencies still call require(); this gives ESM bundles a working one.
  banner: { js: "import { createRequire } from 'node:module'; const require = createRequire(import.meta.url);" },
  logLevel: "info",
});
