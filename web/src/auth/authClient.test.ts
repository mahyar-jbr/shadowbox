/** Tests for the sign-in client (plain errors, tokens only when signed in, nothing personal sent) and its local stand-in. */
import { createAuthClient, secondsLeft } from "./authClient";
import { createMockAuth } from "./mockAuth";

const jwt = (exp: number) => `x.${btoa(JSON.stringify({ exp })).replace(/=+$/, "")}.y`;
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status });

describe("authClient", () => {
  it("signs in with cookies and turns Better Auth codes into plain words", async () => {
    const seen: RequestInit[] = [];
    const client = createAuthClient("/api/auth", async (_url, init) => {
      seen.push(init!);
      return json(401, { code: "INVALID_EMAIL_OR_PASSWORD", message: "Invalid email or password" });
    });
    await expect(client.signIn("a@b.test", "nope-nope")).rejects.toThrow("That email and password don't match.");
    expect(seen[0]?.credentials).toBe("include");
  });

  it("caches the API token until a minute before it expires", async () => {
    let calls = 0;
    const now = Math.floor(Date.now() / 1000);
    const client = createAuthClient("/api/auth", async (url) => {
      if (String(url).endsWith("/token")) {
        calls++;
        return json(200, { token: jwt(now + 15 * 60) });
      }
      return json(200, { user: { id: "u1", email: "a@b.test" } });
    });
    const first = await client.getToken();
    expect(first).not.toBeNull();
    expect(await client.getToken()).toBe(first);
    expect(calls).toBe(1);
  });

  it("has no token when signed out", async () => {
    const client = createAuthClient("/api/auth", async () => json(401, { code: "UNAUTHORIZED" }));
    expect(await client.getToken()).toBeNull();
    expect(await client.getSession()).toBeNull();
  });

  it("asks once who is signed in, and never asks a guest's calls to wait for a token", async () => {
    const paths: string[] = [];
    const client = createAuthClient("/api/auth", async (url) => {
      paths.push(String(url));
      return json(200, null); // Better Auth's answer when no one is signed in
    });
    const [session, ...tokens] = await Promise.all([client.getSession(), client.getToken(), client.getToken(), client.getToken()]);
    expect(session).toBeNull();
    expect(tokens).toEqual([null, null, null]);
    expect(paths).toEqual(["/api/auth/get-session"]);
  });

  it("counts a page that isn't Better Auth's as signed out, without asking for a token", async () => {
    const paths: string[] = [];
    const client = createAuthClient("/api/auth", async (url) => {
      paths.push(String(url));
      return new Response("<!doctype html><title>Shadowbox</title>", { status: 200, headers: { "Content-Type": "text/html" } });
    });
    expect(await client.getToken()).toBeNull();
    expect(await client.getSession()).toBeNull();
    expect(paths).toEqual(["/api/auth/get-session"]);
  });

  it("after signing in, gets a token without checking again, and after signing out asks for none", async () => {
    const paths: string[] = [];
    const now = Math.floor(Date.now() / 1000);
    const client = createAuthClient("/api/auth", async (url) => {
      const path = String(url);
      paths.push(path);
      if (path.endsWith("/token")) return json(200, { token: jwt(now + 15 * 60) });
      return json(200, { user: { id: "u1", email: "a@b.test" } });
    });
    await client.signIn("a@b.test", "long-enough");
    expect(await client.getToken()).not.toBeNull();
    expect(paths).toEqual(["/api/auth/sign-in/email", "/api/auth/token"]);

    await client.signOut();
    expect(await client.getToken()).toBeNull();
    expect(await client.getSession()).toBeNull();
    expect(paths).toEqual(["/api/auth/sign-in/email", "/api/auth/token", "/api/auth/sign-out"]);
  });

  it("sends no name of the user's own when creating an account", async () => {
    let body: Record<string, string> = {};
    const client = createAuthClient("/api/auth", async (_url, init) => {
      body = JSON.parse(String(init?.body));
      return json(200, { user: { id: "u1", email: "a@b.test" } });
    });
    await client.signUp("a@b.test", "long-enough");
    expect(body).toEqual({ email: "a@b.test", password: "long-enough", name: "Shadowbox user" });
  });

  it("reads a token's time left", () => {
    expect(Math.round(secondsLeft(jwt(1_000_900), 1_000_000_000)!)).toBe(900);
    expect(secondsLeft("not-a-jwt")).toBeNull();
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
