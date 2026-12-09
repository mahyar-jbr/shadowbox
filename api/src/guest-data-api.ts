/** SigV4 transport for the guest service's two Amplify Data API RPCs. */
import { defaultProvider } from "@aws-sdk/credential-provider-node";
import { Hash } from "@smithy/core/serde";
import { HttpRequest } from "@smithy/core/transport";
import { SignatureV4 } from "@smithy/signature-v4";
import type { GuestRpc } from "../../db/guest.ts";

type GuestDataApiEnv = {
  backendUrl?: string;
  awsRegion?: string;
  fetch?: typeof fetch;
};

/** Sign server-side with the Lambda role's credentials or the local SDK provider. */
export function createGuestRpc({ backendUrl, awsRegion, fetch: send = fetch }: GuestDataApiEnv): GuestRpc {
  const signer = awsRegion && new SignatureV4({
    credentials: defaultProvider(),
    region: awsRegion,
    service: "amplifygen3",
    sha256: Hash.bind(null, "sha256"),
  });

  return async ({ name, args }) => {
    if (!backendUrl || !signer) throw new Error("The guest database is unavailable.");
    const url = new URL(`/rest/rpc/${name}`, backendUrl);
    const loopback = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
    if (url.username || url.password || (url.protocol !== "https:" && !(url.protocol === "http:" && loopback))) {
      throw new Error("The guest database endpoint is invalid.");
    }

    const body = JSON.stringify(args);
    const request = await signer.sign(new HttpRequest({
      method: "POST",
      protocol: url.protocol,
      hostname: url.hostname,
      port: url.port ? Number(url.port) : undefined,
      path: url.pathname,
      headers: { host: url.host, "content-type": "application/json" },
      body,
    }));
    const response = await send(url, {
      method: request.method,
      headers: request.headers,
      body,
      redirect: "error",
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) throw new Error("The guest database request failed.");
    return response.json();
  };
}
