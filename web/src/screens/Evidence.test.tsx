/** Tests for the Evidence tab: the files as exhibits, Add a file, limits, two at a time, and retries. */
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router";
import { api, configureApi, type UploadFn } from "../api/client";
import { createMockFetch } from "../api/mock";
import { CaseScreen } from "./CaseScreen";

// jsdom has no canvas. The real photo steps are tested in photos.test.ts and in a browser.
vi.mock("../lib/photos", async (importOriginal) => {
  const original = await importOriginal<typeof import("../lib/photos")>();
  return {
    ...original,
    fileSha256: async (file: File) => file.name,
    prepareFile: async (file: File) => {
      const pdf = file.type === "application/pdf";
      return { blob: file, name: pdf ? file.name : original.jpegName(file.name), type: pdf ? "application/pdf" : "image/jpeg" };
    },
  };
});

let mock: ReturnType<typeof createMockFetch>;
let caseId: string;
let linkCalls: number;
let maxAtOnce: number;
let loseUploadReply: boolean;

beforeEach(async () => {
  localStorage.clear();
  linkCalls = 0;
  maxAtOnce = 0;
  loseUploadReply = false;
  mock = createMockFetch({ delayMs: 20 });
  let active = 0;
  const countingUpload: UploadFn = async (...args) => {
    active++;
    maxAtOnce = Math.max(maxAtOnce, active);
    try {
      await mock.upload(...args);
    } finally {
      active--;
    }
  };
  configureApi({
    baseUrl: "/api",
    getAuthToken: async () => "user-token",
    upload: countingUpload,
    fetch: async (input, init) => {
      const upload = String(input).endsWith("/evidence/upload-url");
      if (upload) linkCalls++;
      const response = await mock(input, init);
      if (upload && loseUploadReply) {
        loseUploadReply = false;
        throw new Error("Fixture connection loss after reserving the exhibit");
      }
      return response;
    },
  });
  caseId = (await api("POST /cases", { body: { type: "LTB_T6", title: "No heat", consent: true } })).id;
});

function renderEvidence() {
  const view = render(
    <MemoryRouter initialEntries={[`/cases/${caseId}/evidence`]}>
      <Routes>
        <Route path="cases/:id/evidence" element={<CaseScreen tab="evidence" />} />
        <Route path="cases/:id/timeline" element={<p>Timeline tab</p>} />
      </Routes>
    </MemoryRouter>,
  );
  const input = () => view.container.querySelector<HTMLInputElement>("#evidence-files")!;
  return { ...view, input };
}

const pdf = (name: string) => new File(["%PDF-1.4"], name, { type: "application/pdf" });
const jpg = (name: string) => new File(["jpeg"], name, { type: "image/jpeg" });

const evidence = () => within(screen.getByRole("list", { name: "Your evidence" }));

it("starts empty, and adds files through the Add a file sheet", async () => {
  renderEvidence();
  expect(await screen.findByRole("heading", { name: "No files yet" })).toBeTruthy();
  await userEvent.click(screen.getByRole("button", { name: "Add a file" }));
  const sheet = screen.getByRole("dialog", { name: "Add a file" });
  for (const name of ["Take a photo", "Choose a photo", "Choose a file"]) expect(within(sheet).getByRole("button", { name: new RegExp(`^${name}`) })).toBeTruthy();
  expect(sheet.textContent).toContain("Have many screenshots from one text thread? Put them in one PDF.");
  expect(sheet.textContent).toContain("Photos are made smaller before upload, which also removes location data.");
  await userEvent.click(within(sheet).getByRole("button", { name: /^Choose a file/ }));
  await vi.waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
});

it("uploads and reads each file, two at a time, then offers the timeline", async () => {
  const { input } = renderEvidence();
  await screen.findByRole("heading", { name: "No files yet" });

  await userEvent.upload(input(), [jpg("thermostat.jpg"), pdf("hydro-bill.pdf"), jpg("text-to-manager.jpg")]);

  expect(await screen.findByRole("link", { name: "Check your timeline" }, { timeout: 3000 })).toBeTruthy();
  const rows = evidence().getAllByRole("listitem").map((li) => li.textContent);
  // Each card: its sticker, title, kind and status; then the empty sleeve for the next file
  expect(rows).toEqual(["Exhibit 1ThermostatPhotoRead", "Exhibit 2Hydro billPDFRead", "Exhibit 3Text to managerPhotoRead", "Add a file"]);
  expect(maxAtOnce).toBe(2);
  expect(mock.uploads.map((u) => u.fields["Content-Type"])).toEqual(["image/jpeg", "application/pdf", "image/jpeg"]);
  expect(await screen.findByText("3 of 10 files")).toBeTruthy();
  // The panel's own status, not the app bar's offline line (empty while online)
  const said = screen.getAllByRole("status").map((s) => s.textContent ?? "");
  expect(said.some((t) => t.includes("added as Exhibit"))).toBe(true);
});

it("checks the 10-file limit before asking for any upload link", async () => {
  const { input } = renderEvidence();
  await screen.findByRole("heading", { name: "No files yet" });
  await userEvent.upload(input(), Array.from({ length: 11 }, (_, i) => pdf(`page-${i + 1}.pdf`)));
  expect(screen.getByRole("alert").textContent).toBe("A case holds up to 10 files. You can add 10 more.");
  expect(linkCalls).toBe(0);
});

it("retries only the reading when reading fails", async () => {
  const { input } = renderEvidence();
  await screen.findByRole("heading", { name: "No files yet" });
  await userEvent.upload(input(), [pdf("fail-read-lease.pdf")]);
  expect(await screen.findByText("We couldn't read this file. Try again.")).toBeTruthy();
  expect(evidence().getByText("Couldn't read")).toBeTruthy();
  await userEvent.click(screen.getByRole("button", { name: "Try again for fail-read-lease.pdf" }));
  expect(await evidence().findByText("Fail read lease")).toBeTruthy();
  await vi.waitFor(() => expect(evidence().getByText("Read")).toBeTruthy());
  expect(linkCalls).toBe(1);
  expect(mock.uploads).toHaveLength(1);
});

it("says plainly when an upload can't reach storage", async () => {
  const { input } = renderEvidence();
  await screen.findByRole("heading", { name: "No files yet" });
  await userEvent.upload(input(), [jpg("fail-upload.jpg")]);
  expect(await evidence().findByText("Didn't upload")).toBeTruthy();
  expect(screen.getByRole("button", { name: "Try again for fail-upload.jpg" })).toBeTruthy();
});

it("offers Try again for files a past visit left unread", async () => {
  const link = await api("POST /evidence/upload-url", {
    body: { caseId, fileName: "fail-read-photo.jpg", contentType: "image/jpeg", sizeBytes: 4, sha256: "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=" },
  });
  await mock.upload(link.upload, jpg("x"), "fail-read-photo.jpg", () => {});
  await api("POST /evidence/:exhibitId/read", { params: { exhibitId: link.exhibitId } }).catch(() => {});

  renderEvidence();
  await screen.findByRole("list", { name: "Your evidence" });
  expect(evidence().getByText("Couldn't read")).toBeTruthy();
  // Until reads say why they failed, the chip says it once: no second line repeating it
  expect(evidence().queryByText("Couldn't be read")).toBeNull();
  await userEvent.click(evidence().getByRole("button", { name: "Try again for exhibit 1" }));
  await vi.waitFor(() => expect(evidence().getByText("Read")).toBeTruthy());
});

it("counts the same files on the Evidence tab and in the panel, files on their way included", async () => {
  const { input } = renderEvidence();
  await screen.findByRole("heading", { name: "No files yet" });
  const tab = screen.getByRole("tab", { name: /^Evidence/ });
  const shown = () => screen.getByText(/^\d+ of 10 files$/).textContent!.split(" ")[0]!;
  await userEvent.upload(input(), [jpg("thermostat.jpg"), pdf("hydro-bill.pdf"), jpg("text-to-manager.jpg")]);
  // Right away, before the case has heard of them all
  await screen.findByText(/^\d+ of 10 files$/);
  expect(tab.textContent).toContain(shown());
  // And once every file is in
  await screen.findByRole("link", { name: "Check your timeline" }, { timeout: 3000 });
  expect(shown()).toBe("3");
  expect(tab.textContent).toContain("3");
});

it("can retry after a lost upload form response without allocating another exhibit", async () => {
  const { input } = renderEvidence();
  await screen.findByRole("heading", { name: "No files yet" });
  loseUploadReply = true;
  await userEvent.upload(input(), [pdf("retry-document.pdf")]);
  await userEvent.click(await screen.findByRole("button", { name: "Try again for retry-document.pdf" }));
  expect(await evidence().findByText("Retry document")).toBeTruthy();
  await vi.waitFor(() => expect(evidence().getByText("Read")).toBeTruthy());
  expect(linkCalls).toBe(2);
  const saved = await api("GET /cases/:id", { params: { id: caseId } });
  expect(saved.exhibits).toHaveLength(1);
  expect(mock.uploads).toHaveLength(1);
});
