/** Tests for the sign-in client: plain errors, token caching, nothing personal sent. */
import { createAuthClient, secondsLeft } from "./authClient";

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
      return json(200, {});
    });
    const first = await client.getToken();
    expect(await client.getToken()).toBe(first);
    expect(calls).toBe(1);
  });

  it("has no token when signed out", async () => {
    const client = createAuthClient("/api/auth", async () => json(401, { code: "UNAUTHORIZED" }));
    expect(await client.getToken()).toBeNull();
    expect(await client.getSession()).toBeNull();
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
