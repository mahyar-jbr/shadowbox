import { createRemoteJWKSet, customFetch, jwtVerify } from "jose";
import { backendOrigin } from "./data-api.ts";

type UserAuthEnv = { backendUrl?: string; publishableKey?: string; fetch?: typeof fetch };

/** Verify the Gen 3 access token against keys and claims bound to the configured backend. */
export function createUserVerifier({ backendUrl, publishableKey, fetch }: UserAuthEnv) {
  const origin = backendOrigin(backendUrl);
  const keys = origin && publishableKey && createRemoteJWKSet(new URL("/auth/jwks", origin), {
    [customFetch]: fetch,
    timeoutDuration: 5000,
    headers: { apikey: publishableKey },
  });
  return async (authorization: string): Promise<{ jwt: string; userId: string } | null> => {
    if (!origin || !keys || authorization.length > 8192) return null;
    const jwt = /^Bearer ([\w-]+\.[\w-]+\.[\w-]+)$/i.exec(authorization)?.[1];
    if (!jwt) return null;
    try {
      const { payload } = await jwtVerify(jwt, keys, {
        algorithms: ["ES256"],
        issuer: origin.origin,
        audience: origin.origin,
        requiredClaims: ["sub", "exp"],
      });
      return typeof payload.sub === "string" && payload.sub.trim()
        ? { jwt, userId: payload.sub }
        : null;
    } catch {
      return null;
    }
  };
}
