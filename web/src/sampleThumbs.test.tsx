import { fireEvent, render } from "@testing-library/react";
import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath, URL as NodeURL } from "node:url";
import { ExhibitItem, exhibitLook, sampleThumb } from "./components/casebits";

const sampleDir = fileURLToPath(new NodeURL("../public/sample/", import.meta.url));
const manifest = JSON.parse(readFileSync(fileURLToPath(new NodeURL("../scripts/sample-thumbs.json", import.meta.url)), "utf8")) as Record<
  string,
  { sha256: string; thumb: string }
>;

it("has a thumbnail made from the current version of every sample file", () => {
  const files = readdirSync(sampleDir).filter((n) => /^exhibit-\d+\.(png|jpe?g|pdf)$/i.test(n));
  expect(files.length).toBeGreaterThan(0);
  expect(Object.keys(manifest).sort()).toEqual([...files].sort());
  for (const name of files) {
    const hash = createHash("sha256").update(readFileSync(join(sampleDir, name))).digest("hex");
    expect(hash, `${name} changed: run npm run thumbs in web/`).toBe(manifest[name]?.sha256);
    expect(existsSync(join(sampleDir, manifest[name]!.thumb)), `${name} has no thumbnail`).toBe(true);
    expect(sampleThumb(`/sample/${name}`)).toBe(`/sample/${manifest[name]!.thumb}`);
  }
});

it("gives only the sample case's own files a thumbnail", () => {
  expect(sampleThumb("/sample/exhibit-4.pdf")).toBe("/sample/thumbs/exhibit-4.webp");
  expect(sampleThumb("/sample/exhibit-3.jpg")).toBe("/sample/thumbs/exhibit-3.webp");
  expect(sampleThumb("https://files.example.test/cases/c1/exhibit-1.png?X-Amz-Signature=abc")).toBeUndefined();
  expect(sampleThumb("/sample/../secret.png")).toBeUndefined();
  expect(sampleThumb(undefined)).toBeUndefined();
  expect(exhibitLook({ fileUrl: "/sample/exhibit-5.pdf", title: "City inspection notice" })).toEqual({ kind: "pdf", thumb: "/sample/thumbs/exhibit-5.webp" });
  expect(exhibitLook({ fileUrl: "https://files.example.test/x.jpg?sig=1", title: "Photo" })).toEqual({ kind: "photo", thumb: undefined });
});

it("shows the file's picture as decoration beside its title, and the drawing if the picture fails", () => {
  const look = exhibitLook({ fileUrl: "/sample/exhibit-3.jpg", title: "Photo of the thermostat" });
  const { container, getByText } = render(
    <ul>
      <ExhibitItem number={3} {...look} title="Photo of the thermostat" status={{ tone: "done", text: "Read" }} />
    </ul>,
  );
  expect(getByText("Photo of the thermostat")).toBeTruthy();
  const doc = container.querySelector(".sb-docsheet")!;
  expect(doc.getAttribute("aria-hidden")).toBe("true"); // the title beside it already names the file
  const img = doc.querySelector("img")!;
  expect(img.getAttribute("src")).toBe("/sample/thumbs/exhibit-3.webp");
  expect(img.getAttribute("alt")).toBe("");
  fireEvent.error(img);
  expect(doc.querySelector("img")).toBeNull();
  expect(doc.querySelector("svg")).toBeTruthy();
});
