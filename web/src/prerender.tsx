/**
 * Build time only: the landing page as HTML. scripts/prerender.mjs puts it in
 * dist/index.html, so a reader that doesn't run JavaScript still gets it.
 */
import { renderToString } from "react-dom/server";
import { MemoryRouter } from "react-router";
import { App } from "./App";
import { AuthProvider } from "./auth/AuthContext";
import { createMockAuth } from "./auth/mockAuth";

/** The landing page in its frame, as a signed-out visitor first sees it. Effects don't run, so nothing is fetched. */
export function renderLanding(): string {
  return renderToString(
    <AuthProvider client={createMockAuth()}>
      <MemoryRouter initialEntries={["/"]}>
        <App />
      </MemoryRouter>
    </AuthProvider>,
  );
}
