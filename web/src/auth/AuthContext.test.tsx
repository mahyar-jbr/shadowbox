/** Tests for the sign-in provider: a screen's first API call already carries the user's token. */
import { render, waitFor } from "@testing-library/react";
import { useEffect } from "react";
import { api, configureApi } from "../api/client";
import { AuthProvider } from "./AuthContext";
import type { AuthClient } from "./authClient";

/** A screen that calls the API as it first appears, as the case screens do. */
function CallsOnMount() {
  useEffect(() => {
    void api("GET /health", {}).catch(() => {});
  }, []);
  return null;
}

it("hands the API the user's token before any screen's first call", async () => {
  localStorage.clear();
  const sent: (string | null)[] = [];
  configureApi({
    baseUrl: "",
    getAuthToken: async () => null,
    fetch: async (_url, init) => {
      sent.push(new Headers(init?.headers).get("Authorization"));
      return new Response(JSON.stringify({ ok: true, version: "test", db: "ok" }), { status: 200 });
    },
  });
  const client: AuthClient = {
    getSession: async () => ({ id: "u1", email: "a@b.test" }),
    signIn: async () => ({ id: "u1", email: "a@b.test" }),
    signUp: async () => ({ id: "u1", email: "a@b.test" }),
    signOut: async () => {},
    getToken: async () => "the-users-token",
    requestReset: async () => {},
    resetPassword: async () => {},
  };
  render(
    <AuthProvider client={client}>
      <CallsOnMount />
    </AuthProvider>,
  );
  await waitFor(() => expect(sent).toHaveLength(1));
  expect(sent[0]).toBe("Bearer the-users-token");
});
