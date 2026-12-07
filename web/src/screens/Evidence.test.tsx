/** Tests for evidence upload: limits, two at a time, and retries. */
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router";
import { api, configureApi, type UploadFn } from "../api/client";
import { createMockFetch } from "../api/mock";
import { Evidence } from "./Evidence";

// jsdom has no canvas. The real photo steps are tested in photos.test.ts and in a browser.
vi.mock("../lib/photos", async (importOriginal) => {
  const original = await importOriginal<typeof import("../lib/photos")>();
  return {
    ...original,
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

beforeEach(async () => {
  localStorage.clear();
  linkCalls = 0;
  maxAtOnce = 0;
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
    fetch: (input, init) => {
      if (String(input).endsWith("/evidence/upload-url")) linkCalls++;
      return mock(input, init);
    },
  });
  caseId = (await api("POST /cases", { body: { type: "LTB_T6", title: "No heat", consent: true } })).id;
});

function renderEvidence() {
  const view = render(
    <MemoryRouter initialEntries={[`/cases/${caseId}/evidence`]}>
      <Routes>
        <Route path="cases/:id/evidence" element={<Evidence />} />
        <Route path="cases/:id" element={<p>Case page</p>} />
      </Routes>
    </MemoryRouter>,
  );
  const input = () => view.container.querySelector<HTMLInputElement>("#evidence-files")!;
  return { ...view, input };
}

const pdf = (name: string) => new File(["%PDF-1.4"], name, { type: "application/pdf" });
const jpg = (name: string) => new File(["jpeg"], name, { type: "image/jpeg" });

it("uploads and reads each file, two at a time, then offers the timeline", async () => {
  const { input } = renderEvidence();
  await screen.findByRole("heading", { name: "Add evidence" });
  expect(screen.getByText("Room for 10 more files.")).toBeTruthy();

  await userEvent.upload(input(), [jpg("thermostat.jpg"), pdf("hydro-bill.pdf"), jpg("text-to-manager.jpg")]);

  expect(await screen.findByRole("link", { name: "Check your timeline" }, { timeout: 3000 })).toBeTruthy();
  const list = within(screen.getByRole("list", { name: "Files you're adding" }));
  expect(list.getByText("Added as Exhibit 1: Thermostat")).toBeTruthy();
  expect(list.getByText("Added as Exhibit 2: Hydro bill")).toBeTruthy();
  expect(list.getByText("Added as Exhibit 3: Text to manager")).toBeTruthy();
  expect(maxAtOnce).toBe(2);
  expect(mock.uploads.map((u) => u.fields["Content-Type"])).toEqual(["image/jpeg", "application/pdf", "image/jpeg"]);
  expect(await screen.findByText("Room for 7 more files.")).toBeTruthy();
});

it("checks the 10-file limit before asking for any upload link", async () => {
  const { input } = renderEvidence();
  await screen.findByRole("heading", { name: "Add evidence" });
  expect(screen.getByText("Have many screenshots from one text thread? Put them in one PDF.")).toBeTruthy();
  await userEvent.upload(input(), Array.from({ length: 11 }, (_, i) => pdf(`page-${i + 1}.pdf`)));
  expect(screen.getByRole("alert").textContent).toBe("A case holds up to 10 files. You can add 10 more.");
  expect(linkCalls).toBe(0);
});

it("retries only the reading when reading fails", async () => {
  const { input } = renderEvidence();
  await screen.findByRole("heading", { name: "Add evidence" });
  await userEvent.upload(input(), [pdf("fail-read-lease.pdf")]);
  expect(await screen.findByText("Didn't upload. We couldn't read this file. Try again.")).toBeTruthy();
  await userEvent.click(screen.getByRole("button", { name: "Try fail-read-lease.pdf again" }));
  expect(await screen.findByText("Added as Exhibit 1: Fail read lease")).toBeTruthy();
  expect(linkCalls).toBe(1);
  expect(mock.uploads).toHaveLength(1);
});

it("says plainly when an upload can't reach storage", async () => {
  const { input } = renderEvidence();
  await screen.findByRole("heading", { name: "Add evidence" });
  await userEvent.upload(input(), [jpg("fail-upload.jpg")]);
  expect(await screen.findByText(/^Didn't upload\./)).toBeTruthy();
  expect(screen.getByRole("button", { name: "Try fail-upload.jpg again" })).toBeTruthy();
});

it("offers Try again for files a past visit left unread", async () => {
  const link = await api("POST /evidence/upload-url", {
    body: { caseId, fileName: "fail-read-photo.jpg", contentType: "image/jpeg", sizeBytes: 4 },
  });
  await mock.upload(link.upload, jpg("x"), "fail-read-photo.jpg", () => {});
  await api("POST /evidence/:exhibitId/read", { params: { exhibitId: link.exhibitId } }).catch(() => {});

  renderEvidence();
  const stuck = await screen.findByRole("region", { name: "Files that need another try" });
  expect(within(stuck).getByText("Couldn't be read")).toBeTruthy();
  await userEvent.click(within(stuck).getByRole("button", { name: "Try exhibit 1 again" }));
  await vi.waitFor(() => expect(screen.queryByRole("region", { name: "Files that need another try" })).toBeNull());
});
