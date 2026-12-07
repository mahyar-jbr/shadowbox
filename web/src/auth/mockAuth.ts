/** Sign-in for local work: accounts live in memory, and any password of 8+ characters works for new ones. */
import { AuthError, MIN_PASSWORD, type AuthClient, type User } from "./authClient";

export function createMockAuth(): AuthClient {
  const accounts = new Map<string, { user: User; password: string }>();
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
      return current ? `mock-token-${current.id}` : null;
    },
  };
}
