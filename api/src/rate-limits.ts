import { createHmac } from "node:crypto";
import { isIP } from "node:net";

/** Derive an IP key from the Lambda runtime's source address and the stack's existing secret. */
export function guestRoundIpKey(sourceIp: unknown, writeProof: string | undefined): string | undefined {
  if (typeof sourceIp !== "string" || !writeProof || !/^[a-f\d]{64}$/i.test(writeProof)) return;
  const family = isIP(sourceIp);
  if (!family || sourceIp.includes("%")) return;

  let address = sourceIp;
  if (family === 6) {
    address = new URL(`http://[${sourceIp}]/`).hostname.slice(1, -1);
    const mapped = /^::ffff:([a-f0-9]+):([a-f0-9]+)$/.exec(address);
    if (mapped) {
      const high = parseInt(mapped[1], 16);
      const low = parseInt(mapped[2], 16);
      address = [high >>> 8, high & 255, low >>> 8, low & 255].join(".");
    }
  }

  const digest = createHmac("sha256", Buffer.from(writeProof, "hex"))
    .update("shadowbox/guest-round-ip/v1\0" + address)
    .digest("hex");
  return `\\x${digest}`;
}
