// Adds a Content-Security-Policy to the built page (dist/index.html), after
// prerender.mjs has written the landing page into it. Gen 3 sends no custom response
// headers for a static app, so the policy is a <meta> tag (D79):
// - scripts only from this site, plus the page's own inline script by its hash;
// - inline styles only the landing page's own values, by hash (React sets the rest
//   through the DOM, which a CSP doesn't block);
// - network calls only to this site, this app's Gen 3 backend, our API and the
//   evidence bucket, from the build's environment, so each app gets its own addresses.
// No third-party script, font or connection is allowed.
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";

const file = new URL("../dist/index.html", import.meta.url);
let html = readFileSync(file, "utf8");
if (html.includes('http-equiv="Content-Security-Policy"')) throw new Error("dist/index.html already has a CSP");

const hash = (text) => `'sha256-${createHash("sha256").update(text, "utf8").digest("base64")}'`;
const unique = (values) => [...new Set(values)];
const origin = (url) => {
  try {
    return url ? new URL(url).origin : "";
  } catch {
    return "";
  }
};

const scripts = unique([...html.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g)].map((m) => hash(m[1])));
const styles = unique([...html.matchAll(/ style="([^"]*)"/g)].map((m) => hash(m[1])));
const bucket = process.env.EVIDENCE_BUCKET;
const files = bucket ? [`https://${bucket}.s3.amazonaws.com`, `https://${bucket}.s3.us-east-1.amazonaws.com`] : [];
const connect = unique(["'self'", origin(process.env.AMPLIFY_BACKEND_URL), origin(process.env.VITE_API_BASE_URL), ...files].filter(Boolean));

const policy = [
  "default-src 'self'",
  ["script-src 'self'", ...scripts].join(" "),
  ["style-src 'self'", ...(styles.length ? ["'unsafe-hashes'", ...styles] : [])].join(" "),
  ["img-src 'self' data: blob:", ...files].join(" "),
  "font-src 'self' data:",
  `connect-src ${connect.join(" ")}`,
  "media-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
].join("; ");

const charset = '<meta charset="utf-8" />';
if (!html.includes(charset)) throw new Error("dist/index.html has no charset meta to put the CSP after");
html = html.replace(charset, `${charset}\n    <meta http-equiv="Content-Security-Policy" content="${policy}" />`);
writeFileSync(file, html);
console.log(`CSP added to dist/index.html: connect-src ${connect.join(" ")}`);
