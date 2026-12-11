/** Sign-in for local work: accounts live in memory, and any password of 8+ characters works for new ones. */
import { AuthError, MIN_PASSWORD, ResetLinkError, type AuthClient, type User } from "./authClient";

/**
 * `fixtureToken` is the local scripted API's fixture user token (api/stubs/README.md). With it, every
 * signed-in call sends that token, so the scripted API's signed-in routes answer. Without it, any token works.
 */
export function createMockAuth(fixtureToken?: string): AuthClient {
  const accounts = new Map<string, { user: User; password: string }>();
  /** Reset links not used yet: their token, and whose account they open. */
  const resets = new Map<string, string>();
  let current: User | null = null;

  return {
    async getSession() {
      return current;
    },
    async signUp(email, password) {
      const key = email.trim().toLowerCase();
      if (accounts.has(key)) throw new AuthError("There's already an account with that email. Sign in instead.");
      if (password.length < MIN_PASSWORD) throw new AuthError("Use at least 8 characters for your password.");
      const user = { id: crypto.randomUUID(), email: key };
      accounts.set(key, { user, password });
      current = user;
      return user;
    },
    async signIn(email, password) {
      const account = accounts.get(email.trim().toLowerCase());
      if (!account || account.password !== password) throw new AuthError("That email and password don't match. Check them and try again.");
      current = account.user;
      return account.user;
    },
    async signOut() {
      current = null;
    },
    async getToken() {
      return current ? (fixtureToken ?? `mock-token-${current.id}`) : null;
    },
    async requestReset(email, redirectTo) {
      const key = email.trim().toLowerCase();
      // No account, no link: but the answer is the same, as the real backend's is
      if (!accounts.has(key)) return;
      const token = crypto.randomUUID();
      resets.set(token, key);
      // There's no email on this device, so the link the email would carry goes to the console
      console.info(`Reset link: ${redirectTo}?token=${token}`);
    },
    async resetPassword(token, newPassword) {
      const account = accounts.get(resets.get(token) ?? "");
      if (!account) throw new ResetLinkError();
      if (newPassword.length < MIN_PASSWORD) throw new AuthError("Use at least 8 characters for your password.");
      resets.delete(token);
      account.password = newPassword;
      current = null;
    },
  };
}
