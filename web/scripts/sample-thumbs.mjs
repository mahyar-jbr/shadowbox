/**
 * Makes the sample case's thumbnails: each file in public/sample/ becomes a small WebP in
 * public/sample/thumbs/. An image is scaled down; a PDF's first page is rendered. Run `npm run thumbs`
 * in web/ whenever a sample file changes; a test fails until you do.
 *
 * Needs pdftoppm (poppler) and cwebp (libwebp): `brew install poppler webp`, or
 * `apt-get install poppler-utils webp`. Location and other metadata are never copied.
 */
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

/** The longest side of a thumbnail in pixels: sharp at twice the widest document card on screen. */
const LONGEST = 640;
const SAMPLE_FILE = /^exhibit-\d+\.(png|jpe?g|pdf)$/i;

const sampleDir = fileURLToPath(new URL("../public/sample/", import.meta.url));
const thumbsDir = join(sampleDir, "thumbs");
const manifestPath = fileURLToPath(new URL("./sample-thumbs.json", import.meta.url));

const sha256 = (path) => createHash("sha256").update(readFileSync(path)).digest("hex");

mkdirSync(thumbsDir, { recursive: true });
const work = mkdtempSync(join(tmpdir(), "sample-thumbs-"));
const manifest = {};
try {
  for (const name of readdirSync(sampleDir).filter((n) => SAMPLE_FILE.test(n)).sort()) {
    const source = join(sampleDir, name);
    const thumb = `${name.replace(/\.[^.]+$/, "")}.webp`;
    const target = join(thumbsDir, thumb);
    if (/\.pdf$/i.test(name)) {
      const page = join(work, "page");
      execFileSync("pdftoppm", ["-png", "-f", "1", "-l", "1", "-singlefile", "-scale-to", String(LONGEST), source, page]);
      execFileSync("cwebp", ["-quiet", "-q", "80", "-metadata", "none", `${page}.png`, "-o", target]);
    } else {
      execFileSync("cwebp", ["-quiet", "-q", "80", "-metadata", "none", "-resize", String(LONGEST), "0", source, "-o", target]);
    }
    manifest[name] = { sha256: sha256(source), thumb: `thumbs/${thumb}` };
    console.log(`${name} -> thumbs/${thumb}`);
  }
} finally {
  rmSync(work, { recursive: true, force: true });
}
writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
