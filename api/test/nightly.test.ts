// Tests for the nightly check: quiet when healthy, an alert when the database or the API is down.
import { describe, expect, it } from "vitest";
import { runNightly } from "../src/nightly.ts";

function setup(answer: Response | Error) {
  const alerts: { subject: string; message: string }[] = [];
  const urls: string[] = [];
  const deps = {
    apiUrl: "https://api.example.lambda-url.us-east-1.on.aws/",
    fetch: (async (url: string) => {
      urls.push(url);
      if (answer instanceof Error) throw answer;
      return answer;
    }) as unknown as typeof fetch,
    alert: async (subject: string, message: string) => {
      alerts.push({ subject, message });
    },
    now: () => new Date("2026-12-08T08:00:00Z"),
  };
  return { deps, alerts, urls };
}

describe("runNightly", () => {
  it("stays quiet when /health is ok", async () => {
    const { deps, alerts, urls } = setup(Response.json({ ok: true, version: "v", db: "ok" }));
    expect(await runNightly(deps)).toEqual({ healthy: true, status: 200, alerted: false });
    expect(urls).toEqual(["https://api.example.lambda-url.us-east-1.on.aws/health"]);
    expect(alerts).toHaveLength(0);
  });

  it("emails us when the database is down", async () => {
    const { deps, alerts } = setup(Response.json({ ok: false, version: "v", db: "down" }, { status: 503 }));
    expect(await runNightly(deps)).toMatchObject({ healthy: false, status: 503, alerted: true });
    expect(alerts[0].subject).toBe("Shadowbox: /health failed");
    expect(alerts[0].message).toContain("database down");
    expect(alerts[0].message).toContain("backend resume");
  });

  it("emails us when the API can't be reached", async () => {
    const { deps, alerts } = setup(new Error("timeout"));
    expect(await runNightly(deps)).toMatchObject({ healthy: false, status: "unreachable", alerted: true });
    expect(alerts).toHaveLength(1);
  });
});
