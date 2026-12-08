/**
 * Sign-in through Gen 3's Better Auth, using its documented email and password
 * endpoints. The session lives in Better Auth's own cookie; the API gets a
 * short-lived token (`/token`, about 15 minutes) as `Authorization: Bearer`.
 */
import { MESSAGES } from "../api/client";

export type User = { id: string; email: string; name?: string };

export type AuthClient = {
  getSession: () => Promise<User | null>;
  signUp: (email: string, password: string) => Promise<User>;
  signIn: (email: string, password: string) => Promise<User>;
  signOut: () => Promise<void>;
  /** A token for the API, or null when signed out. Cached until shortly before it expires. */
  getToken: () => Promise<string | null>;
};

/** A sign-in problem with a message that is safe to show. */
export class AuthError extends Error {}

/** Better Auth's error codes, in plain words. */
const PLAIN: Record<string, string> = {
  INVALID_EMAIL_OR_PASSWORD: "That email and password don't match. Check them and try again.",
  USER_ALREADY_EXISTS: "There's already an account with that email. Sign in instead.",
  PASSWORD_TOO_SHORT: "Use at least 8 characters for your password.",
  PASSWORD_TOO_LONG: "Use a shorter password.",
  INVALID_EMAIL: "Check the email address.",
};

export const MIN_PASSWORD = 8;

/** Seconds left on a JWT, or null if it can't be read. */
export function secondsLeft(token: string, now = Date.now()): number | null {
  try {
    const payload = JSON.parse(atob(token.split(".")[1]!.replace(/-/g, "+").replace(/_/g, "/"))) as { exp?: number };
    return typeof payload.exp === "number" ? payload.exp - now / 1000 : null;
  } catch {
    return null;
  }
}

/** A sign-in client for Better Auth at `baseUrl`, for example "/api/auth". */
export function createAuthClient(baseUrl: string, fetchImpl: typeof fetch = (i, o) => globalThis.fetch(i, o)): AuthClient {
  let cached: { token: string; until: number } | null = null;

  async function call<T>(path: string, init: RequestInit = {}): Promise<T> {
    let res: Response;
    try {
      res = await fetchImpl(baseUrl + path, {
        ...init,
        credentials: "include",
        headers: { Accept: "application/json", ...(init.body ? { "Content-Type": "application/json" } : {}) },
      });
    } catch {
      throw new AuthError(MESSAGES.network);
    }
    const data = (await res.json().catch(() => null)) as (T & { code?: string; message?: string }) | null;
    if (!res.ok) throw new AuthError((data?.code && PLAIN[data.code]) || MESSAGES.server);
    return data as T;
  }

  const userOf = (data: { user?: User } | null) => {
    if (!data?.user) throw new AuthError(MESSAGES.server);
    return data.user;
  };

  return {
    async getSession() {
      try {
        const data = await call<{ user?: User } | null>("/get-session");
        return data?.user ?? null;
      } catch {
        return null;
      }
    },
    async signUp(email, password) {
      cached = null;
      // Better Auth needs a name. We don't ask for one, so nothing personal is stored beyond the email.
      return userOf(await call("/sign-up/email", { method: "POST", body: JSON.stringify({ email, password, name: "Shadowbox user" }) }));
    },
    async signIn(email, password) {
      cached = null;
      return userOf(await call("/sign-in/email", { method: "POST", body: JSON.stringify({ email, password }) }));
    },
    async signOut() {
      cached = null;
      await call("/sign-out", { method: "POST", body: "{}" }).catch(() => {});
    },
    async getToken() {
      if (cached && cached.until > Date.now()) return cached.token;
      try {
        const { token } = await call<{ token: string }>("/token");
        const left = secondsLeft(token) ?? 14 * 60;
        cached = { token, until: Date.now() + Math.max(0, left - 60) * 1000 };
        return token;
      } catch {
        cached = null;
        return null;
      }
    },
  };
}
