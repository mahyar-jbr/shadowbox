/** Sign-in state for the whole app, and RequireAuth for screens that need an account. */
import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useState, type ReactNode } from "react";
import { Navigate, useLocation } from "react-router";
import { configureApi } from "../api/client";
import { RESET_PATH, type AuthClient, type User } from "./authClient";
import { Loading } from "../components/notices";

type AuthState = {
  status: "loading" | "signed-in" | "signed-out";
  user: User | null;
  signIn: (email: string, password: string) => Promise<void>;
  signUp: (email: string, password: string) => Promise<void>;
  signOut: () => Promise<void>;
  /** Emails a link to choose a new password. The same answer whether or not the account exists. */
  requestReset: (email: string) => Promise<void>;
  /** Sets the new password from the link's token. Every session ends, this tab's too. */
  resetPassword: (token: string, newPassword: string) => Promise<void>;
};

const AuthContext = createContext<AuthState | null>(null);

/** Holds who is signed in and hands the API client a fresh token for every call. */
export function AuthProvider(props: { client: AuthClient; children: ReactNode }) {
  const { client } = props;
  const [user, setUser] = useState<User | null>(null);
  const [status, setStatus] = useState<AuthState["status"]>("loading");

  // Every API call asks for a fresh token; signed out, there is none. A layout effect runs before
  // any screen's own effects, so a case opened straight from a link loads with the user's token.
  useLayoutEffect(() => {
    configureApi({ getAuthToken: () => client.getToken() });
  }, [client]);

  useEffect(() => {
    let live = true;
    void client.getSession().then((u) => {
      if (!live) return;
      setUser(u);
      setStatus(u ? "signed-in" : "signed-out");
    });
    return () => {
      live = false;
    };
  }, [client]);

  const signIn = useCallback(
    async (email: string, password: string) => {
      setUser(await client.signIn(email, password));
      setStatus("signed-in");
    },
    [client],
  );
  const signUp = useCallback(
    async (email: string, password: string) => {
      setUser(await client.signUp(email, password));
      setStatus("signed-in");
    },
    [client],
  );
  const signOut = useCallback(async () => {
    await client.signOut();
    setUser(null);
    setStatus("signed-out");
  }, [client]);
  const requestReset = useCallback((email: string) => client.requestReset(email, new URL(RESET_PATH, window.location.origin).href), [client]);
  const resetPassword = useCallback(
    async (token: string, newPassword: string) => {
      await client.resetPassword(token, newPassword);
      setUser(null);
      setStatus("signed-out");
    },
    [client],
  );

  const value = useMemo(
    () => ({ status, user, signIn, signUp, signOut, requestReset, resetPassword }),
    [status, user, signIn, signUp, signOut, requestReset, resetPassword],
  );
  return <AuthContext.Provider value={value}>{props.children}</AuthContext.Provider>;
}

/** The sign-in state and actions. Needs an AuthProvider above it. */
export function useAuth(): AuthState {
  const auth = useContext(AuthContext);
  if (!auth) throw new Error("useAuth needs an AuthProvider");
  return auth;
}

/** Screens for your own cases. Signed out, it sends you to sign in and back again after. */
export function RequireAuth(props: { children: ReactNode }) {
  const { status } = useAuth();
  const location = useLocation();
  if (status === "loading") return <Loading>Checking your sign-in</Loading>;
  if (status === "signed-out") return <Navigate to={`/sign-in?next=${encodeURIComponent(location.pathname)}`} replace />;
  return <>{props.children}</>;
}
