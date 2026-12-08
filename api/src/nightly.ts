// The nightly Lambda: checks /health on the API once a night and emails us through
// SNS if it fails twice in a row (a sleeping backend can miss the first check while it
// wakes). Backend hours, build compute and database size join it in SB-44,
// and /purge in Phase 2. It never sends or logs anything a user wrote.
import { PublishCommand, SNSClient } from "@aws-sdk/client-sns";

/** Everything the check touches, so tests can fake it. */
export type NightlyDeps = {
  apiUrl: string;
  fetch: typeof fetch;
  alert: (subject: string, message: string) => Promise<void>;
  now: () => Date;
  /** Waits before the second try; tests pass one that doesn't wait. */
  sleep?: (ms: number) => Promise<void>;
};

/** How long to wait before checking again. The backend wakes in seconds. */
export const RETRY_AFTER_MS = 20_000;

/** What one night's check found. */
export type NightlyResult = { healthy: boolean; status: number | "unreachable"; alerted: boolean };

type Check = { status: number | "unreachable"; body: { ok?: boolean; db?: string; version?: string } };

async function checkHealth(url: string, deps: NightlyDeps): Promise<Check> {
  try {
    const res = await deps.fetch(url, { signal: AbortSignal.timeout(15000) });
    return { status: res.status, body: (await res.json().catch(() => ({}))) as Check["body"] };
  } catch {
    return { status: "unreachable", body: {} };
  }
}

const isHealthy = (c: Check) => c.status === 200 && c.body.ok === true;

/** Calls /health, and once more after a pause if that fails; emails an alert if both fail. */
export async function runNightly(deps: NightlyDeps): Promise<NightlyResult> {
  const url = `${deps.apiUrl.replace(/\/$/, "")}/health`;
  let check = await checkHealth(url, deps);
  if (!isHealthy(check)) {
    await (deps.sleep ?? ((ms) => new Promise<void>((r) => setTimeout(r, ms))))(RETRY_AFTER_MS);
    check = await checkHealth(url, deps);
  }
  const { status, body } = check;
  const healthy = isHealthy(check);
  if (!healthy) {
    await deps.alert(
      "Shadowbox: /health failed",
      [
        `The nightly check at ${deps.now().toISOString()} got, twice: ${status}, database ${body.db ?? "unknown"}.`,
        `URL: ${url}`,
        "If the backend is paused, resume it with: aws amplifygen3 backend resume --app <app>",
      ].join("\n"),
    );
  }
  console.log(JSON.stringify({ type: "nightly", healthy, status, version: body.version }));
  return { healthy, status, alerted: !healthy };
}

/** Lambda's handler, started by EventBridge Scheduler. */
export const handler = async (): Promise<NightlyResult> => {
  const sns = new SNSClient({});
  return runNightly({
    apiUrl: process.env.API_URL ?? "",
    fetch,
    alert: async (subject, message) => {
      await sns.send(new PublishCommand({ TopicArn: process.env.ALERT_TOPIC_ARN, Subject: subject, Message: message }));
    },
    now: () => new Date(),
  });
};
