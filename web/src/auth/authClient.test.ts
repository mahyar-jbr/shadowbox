/** Tests for sign-in over Gen 3's client (plain errors, tokens only when signed in, nothing personal sent) and its local stand-in. */
import { createClient } from "@aws-amplifygen3/backend-client-js";
import { MESSAGES } from "../api/client";
import { authClientOver, createAuthClient, type Gen3Auth } from "./authClient";
import { createMockAuth } from "./mockAuth";

vi.mock("@aws-amplifygen3/backend-client-js", () => ({
  createClient: vi.fn(() => ({
    auth: { $store: { get: () => ({ likelySignedIn: false }) }, getSession: async () => ({ data: { session: null }, error: null }) },
  })),
}));

type Problem = { code?: string; status?: number; message: string };
const sam = { id: "u1", email: "sam@example.test", name: "Shadowbox user" };

/** A stand-in for Gen 3's auth client: one session, and a record of every call. */
function gen3(options: { session?: { access_token: string } | null; problem?: Problem } = {}) {
  const calls: string[] = [];
  let session = options.session ? { ...options.session, user: sam } : null;
  const result = <T>(data: T) => ({ data, error: options.problem ?? null });
  const auth = {
    $store: { get: () => ({ likelySignedIn: session !== null }) },
    getSession: async () => {
      calls.push("getSession");
      return { data: { session }, error: null };
    },
    signIn: {
      email: async (params: object) => {
        calls.push(`signIn ${JSON.stringify(params)}`);
        return result({ user: options.problem ? null : sam, session });
      },
    },
    signUp: {
      email: async (params: object) => {
        calls.push(`signUp ${JSON.stringify(params)}`);
        return result({ user: options.problem ? null : sam, session });
      },
    },
    signOut: async () => {
      calls.push("signOut");
      session = null;
      return { error: null };
    },
  };
  return { auth: auth as unknown as Gen3Auth, calls };
}

describe("authClient", () => {
  it("keeps the session in this tab only, sent in a header, never in a cookie", async () => {
    const client = createAuthClient("https://backend.example.test", "publishable-key");
    expect(await client.getSession()).toBeNull();
    expect(createClient).toHaveBeenCalledWith("https://backend.example.test", "publishable-key", {
      auth: { authMode: "token", sessionStore: "sessionStorage" },
    });
  });

  it("says plainly when the build has no backend address, and has no one signed in", async () => {
    const quiet = vi.spyOn(console, "error").mockImplementation(() => {});
    const client = createAuthClient("", "");
    expect(quiet).toHaveBeenCalledOnce();
    expect(await client.getSession()).toBeNull();
    expect(await client.getToken()).toBeNull();
    await expect(client.signIn("a@b.test", "long-enough")).rejects.toThrow(MESSAGES.server);
  });

  it("turns the backend's error codes into plain words", async () => {
    const signIn = (problem: Problem) => authClientOver(gen3({ problem }).auth).signIn("a@b.test", "nope-nope");
    await expect(signIn({ code: "invalid_credentials", status: 401, message: "x" })).rejects.toThrow("That email and password don't match.");
    await expect(signIn({ code: "INVALID_EMAIL_OR_PASSWORD", status: 401, message: "x" })).rejects.toThrow("That email and password don't match.");
    await expect(signIn({ status: 0, message: "Failed to fetch" })).rejects.toThrow(MESSAGES.network);
    await expect(signIn({ code: "something_new", status: 500, message: "x" })).rejects.toThrow(MESSAGES.server);
    const signUp = authClientOver(gen3({ problem: { code: "USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL", status: 422, message: "x" } }).auth).signUp("a@b.test", "long-enough");
    await expect(signUp).rejects.toThrow("There's already an account with that email. Sign in instead.");
  });

  it("sends no name of the user's own when creating an account", async () => {
    const { auth, calls } = gen3({ session: { access_token: "jwt" } });
    expect(await authClientOver(auth).signUp("sam@example.test", "long-enough")).toEqual({ id: "u1", email: "sam@example.test" });
    expect(calls).toEqual([`signUp ${JSON.stringify({ email: "sam@example.test", password: "long-enough", name: "Shadowbox user" })}`]);
  });

  it("asks for nothing on a guest's calls", async () => {
    const { auth, calls } = gen3();
    const client = authClientOver(auth);
    expect(await Promise.all([client.getToken(), client.getToken()])).toEqual([null, null]);
    expect(calls).toEqual([]);
  });

  it("gives the API the session's access token while signed in, and none after signing out", async () => {
    const { auth } = gen3({ session: { access_token: "the-session-jwt" } });
    const client = authClientOver(auth);
    expect(await client.getSession()).toEqual({ id: "u1", email: "sam@example.test" });
    expect(await client.getToken()).toBe("the-session-jwt");
    await client.signOut();
    expect(await client.getToken()).toBeNull();
    expect(await client.getSession()).toBeNull();
  });
});

describe("mockAuth", () => {
  it("sends the local scripted API's fixture token once signed in, and none when signed out", async () => {
    const auth = createMockAuth("local-dev-token");
    expect(await auth.getToken()).toBeNull();
    await auth.signUp("a@b.test", "long-enough");
    expect(await auth.getToken()).toBe("local-dev-token");
    await auth.signOut();
    expect(await auth.getToken()).toBeNull();
  });
});
