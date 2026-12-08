/** Tests for the landing page HTML that goes into the built index.html. */
import { configureApi } from "./api/client";
import { LINE_PRACTICE } from "./copy";
import { renderLanding } from "./prerender";

it("has what a reader without JavaScript needs", () => {
  const html = renderLanding();
  const text = html.replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'");
  expect(html).toMatch(/<h1[^>]*>Practice your hearing out loud<\/h1>/);
  expect(text).toContain("Rehearse your Landlord and Tenant Board hearing");
  expect(text).toContain(LINE_PRACTICE);
  for (const rule of ["Give legal advice.", "Judge your case.", "Share your files."]) expect(text).toContain(rule);
  expect(html).toContain('href="/sample"');
  expect(html).toContain('href="/how-it-works"');
});

it("fetches nothing and shows no sign-in state while it renders", () => {
  const fetch = vi.fn();
  configureApi({ fetch });
  const html = renderLanding();
  expect(fetch).not.toHaveBeenCalled();
  expect(html).not.toContain("Sign out");
});
