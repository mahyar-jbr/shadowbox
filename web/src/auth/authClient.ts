/**
 * Sign-in through Gen 3's own client, in token mode (D79). The session is kept in this tab's
 * sessionStorage and sent to the backend in a header, never as a cookie, so sign-in works in
 * Safari and closing the tab signs you out. The API gets the session's short-lived JWT as
 * `Authorization: Bearer`; Gen 3's client mints a fresh one when it runs out.
 */
import type { AuthClientApi } from "@aws-amplifygen3/backend-client-js";
import { MESSAGES } from "../api/client";

export type User = { id: string; email: string };

export type AuthClient = {
  getSession: () => Promise<User | null>;
  signUp: (email: string, password: string) => Promise<User>;
  signIn: (email: string, password: string) => Promise<User>;
  signOut: () => Promise<void>;
  /** A token for the API, or null when signed out. */
  getToken: () => Promise<string | null>;
};

/** A sign-in problem with a message that is safe to show. */
export class AuthError extends Error {}

const WRONG_PASSWORD = "That email and password don't match. Check them and try again.";
const ACCOUNT_EXISTS = "There's already an account with that email. Sign in instead.";
const TOO_SHORT = "Use at least 8 characters for your password.";
const CHECK_EMAIL = "Check the email address.";

/** The backend's error codes, Gen 3's and Better Auth's own, in plain words. */
const PLAIN: Record<string, string> = {
  invalid_credentials: WRONG_PASSWORD,
  INVALID_EMAIL_OR_PASSWORD: WRONG_PASSWORD,
  INVALID_PASSWORD: WRONG_PASSWORD,
  user_already_exists: ACCOUNT_EXISTS,
  email_exists: ACCOUNT_EXISTS,
  USER_ALREADY_EXISTS: ACCOUNT_EXISTS,
  USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL: ACCOUNT_EXISTS,
  weak_password: TOO_SHORT,
  PASSWORD_TOO_SHORT: TOO_SHORT,
  PASSWORD_TOO_LONG: "Use a shorter password.",
  email_address_invalid: CHECK_EMAIL,
  INVALID_EMAIL: CHECK_EMAIL,
};

export const MIN_PASSWORD = 8;

/** The part of Gen 3's auth client Shadowbox uses. Tests pass a stand-in. */
export type Gen3Auth = Pick<AuthClientApi, "signIn" | "signUp" | "signOut" | "getSession" | "$store">;

/** When sign-in can't work on this page: nobody is signed in, and signing in says why, plainly. */
function unavailable(message: string): AuthClient {
  const refuse = async (): Promise<never> => {
    throw new AuthError(message);
  };
  return { getSession: async () => null, signUp: refuse, signIn: refuse, signOut: async () => {}, getToken: async () => null };
}

/**
 * A sign-in client for this app's Gen 3 backend, from its address and publishable key (both public).
 * Gen 3's client loads in its own file as the app starts, so the first page never waits for it.
 */
export function createAuthClient(backendUrl: string, publishableKey: string): AuthClient {
  if (!backendUrl || !publishableKey) {
    console.error("AMPLIFY_BACKEND_URL or AMPLIFY_BACKEND_PUBLISHABLE_KEY isn't set, so sign-in can't reach the backend.");
    return unavailable(MESSAGES.server);
  }
  const ready: Promise<AuthClient> = import("@aws-amplifygen3/backend-client-js").then(
    ({ createClient }) => {
      const backend = createClient(backendUrl, publishableKey, {
        // Token mode keeps the session out of cookies, so Safari doesn't drop it as a third-party
        // cookie, and sessionStorage forgets it when the tab closes (a shared computer at a library).
        auth: { authMode: "token", sessionStore: "sessionStorage" },
      });
      return authClientOver(backend.auth);
    },
    () => unavailable(MESSAGES.network), // offline as the page loaded; a reload tries again
  );
  return {
    getSession: async () => (await ready).getSession(),
    signUp: async (email, password) => (await ready).signUp(email, password),
    signIn: async (email, password) => (await ready).signIn(email, password),
    signOut: async () => (await ready).signOut(),
    getToken: async () => (await ready).getToken(),
  };
}

/** Shadowbox's sign-in, over Gen 3's auth client. */
export function authClientOver(auth: Gen3Auth): AuthClient {
  const plainError = (error: { code?: string; status?: number }) =>
    new AuthError((error.code && PLAIN[error.code]) || (error.status === 0 ? MESSAGES.network : MESSAGES.server));

  const userOf = (user: { id: string; email?: string } | null | undefined): User => {
    if (!user) throw new AuthError(MESSAGES.server);
    return { id: user.id, email: user.email ?? "" };
  };

  return {
    async getSession() {
      const { data, error } = await auth.getSession();
      return error || !data.session ? null : userOf(data.session.user);
    },
    async signUp(email, password) {
      // The backend needs a name. We don't ask for one, so nothing personal is stored beyond the email.
      const { data, error } = await auth.signUp.email({ email, password, name: "Shadowbox user" });
      if (error) throw plainError(error);
      return userOf(data.user);
    },
    async signIn(email, password) {
      const { data, error } = await auth.signIn.email({ email, password });
      if (error) throw plainError(error);
      return userOf(data.user);
    },
    async signOut() {
      await auth.signOut();
    },
    async getToken() {
      // This tab holds no session, so this is a guest: no request at all, and a guest's calls wait on nothing.
      if (auth.$store.get().likelySignedIn === false) return null;
      const { data } = await auth.getSession();
      return data.session?.access_token ?? null;
    },
  };
}
