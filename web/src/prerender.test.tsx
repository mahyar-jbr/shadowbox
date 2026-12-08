/** Tests for the landing page HTML that goes into the built index.html. */
import { configureApi } from "./api/client";
import { renderLanding } from "./prerender";

it("has what a reader without JavaScript needs", () => {
  const html = renderLanding();
  const text = html.replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'");
  expect(html).toMatch(/<h1[^>]*>Rehearse your hearing out loud\.<\/h1>/);
  expect(text).toContain("A practice Landlord and Tenant Board hearing, built from your own evidence.");
  expect(text).toContain("The lines we hold");
  for (const line of ["Practice, never advice", "Clarity, not case strength", "Private by default"]) expect(text).toContain(line);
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
