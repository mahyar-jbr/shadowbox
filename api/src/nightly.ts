// The nightly Lambda: checks /health on the API once a night and emails us through
// SNS if it fails. Backend hours, build compute and database size join it in SB-44,
// and /purge in Phase 2. It never sends or logs anything a user wrote.
import { PublishCommand, SNSClient } from "@aws-sdk/client-sns";

/** Everything the check touches, so tests can fake it. */
export type NightlyDeps = {
  apiUrl: string;
  fetch: typeof fetch;
  alert: (subject: string, message: string) => Promise<void>;
  now: () => Date;
};

/** What one night's check found. */
export type NightlyResult = { healthy: boolean; status: number | "unreachable"; alerted: boolean };

/** Calls /health and emails an alert if it isn't healthy. */
export async function runNightly(deps: NightlyDeps): Promise<NightlyResult> {
  const url = `${deps.apiUrl.replace(/\/$/, "")}/health`;
  let status: number | "unreachable" = "unreachable";
  let body: { ok?: boolean; db?: string; version?: string } = {};
  try {
    const res = await deps.fetch(url, { signal: AbortSignal.timeout(15000) });
    status = res.status;
    body = (await res.json().catch(() => ({}))) as typeof body;
  } catch {
    status = "unreachable";
  }
  const healthy = status === 200 && body.ok === true;
  if (!healthy) {
    await deps.alert(
      "Shadowbox: /health failed",
      [
        `The nightly check at ${deps.now().toISOString()} got: ${status}, database ${body.db ?? "unknown"}.`,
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
