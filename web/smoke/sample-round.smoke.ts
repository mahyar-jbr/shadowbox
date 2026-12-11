/**
 * Live smoke test: one new guest walks the sample case on a real site, the way a judge would,
 * from the timeline through Before you start and a typed round to the hearing pack. It never makes
 * an account; the guest's copy of the sample deletes itself after 24 hours. Each step names itself
 * when it fails. Until the score route (SB-55) is live, the walk stops at the Clarity card and
 * says so; any other error there still fails it.
 *
 *   BASE_URL=https://shadowbox.amplify.app npm run smoke
 */
import { expect, test, type Page } from "@playwright/test";
import { SCORE_CAPTION } from "../../api/contract";

/** Every answer has a date and an exhibit number, the two things the score listens for first. */
const ANSWER = "On November 3, 2026, I texted the property manager that the heat was off. That text is Exhibit 1.";
/** A round asks about a dozen questions. Past this many answers the test ends the round itself. */
const MOST_ANSWERS = 25;
const BETWEEN_ROUNDS = /\/cases\/[^/]+\/rounds\/[^/]+$/;

/** Stops the test with the app's own words when the screen shows an error. */
async function failOnError(page: Page, step: string) {
  const error = page.locator(".sb-notice--error").first();
  if (await error.isVisible()) {
    throw new Error(`${step}: the app shows an error: "${(await error.innerText()).replace(/\s+/g, " ").trim()}"`);
  }
}

test.beforeAll(() => {
  if (!process.env.BASE_URL) {
    throw new Error("Set BASE_URL to the site to test, for example BASE_URL=https://shadowbox.amplify.app npm run smoke");
  }
});

test("a guest runs a typed round of the sample case, from the timeline to the hearing pack", async ({ page }) => {
  const signUps: string[] = [];
  page.on("request", (request) => {
    if (/sign-?up/i.test(request.url())) signUps.push(request.url());
  });
  // The score's answer, to tell a score route that isn't there yet (404) from one that fails
  let scoreStatus: number | null = null;
  page.on("response", (response) => {
    if (response.request().method() === "POST" && /\/score$/.test(new URL(response.url()).pathname)) scoreStatus = response.status();
  });
  const error = page.locator(".sb-notice--error").first();
  const roundIsOver = () => BETWEEN_ROUNDS.test(new URL(page.url()).pathname);

  await test.step("Open the sample case", async () => {
    await page.goto("/sample");
    const timeline = page.getByRole("heading", { name: "Check your timeline" });
    await expect(timeline.or(error), "Open the sample case: neither the timeline nor an error showed").toBeVisible({ timeout: 60_000 });
    await failOnError(page, "Open the sample case");
  });

  await test.step("Check the timeline with Looks right", async () => {
    await page.getByRole("button", { name: "Looks right" }).click();
    const saved = page.getByText("Timeline saved. You can start practising.");
    await expect(saved.or(error), "Looks right: the timeline didn't save").toBeVisible();
    await failOnError(page, "Looks right");
  });

  const send = page.getByRole("button", { name: "Send answer" });
  await test.step("Start round 1 in typed mode, from Before you start", async () => {
    // Rehearse opens Before you start; on a device that hasn't practised yet it offers the mic check or typing
    await page.getByRole("link", { name: "Start a new round" }).click();
    const before = page.getByRole("heading", { name: "Before you start" });
    await expect(before.or(error), "Start round 1: Before you start didn't open").toBeVisible();
    await failOnError(page, "Before you start");
    await page.getByRole("button", { name: "Type my answers" }).click();
    await expect(send.or(error), "Start round 1: the first question never came").toBeVisible({ timeout: 60_000 });
    await failOnError(page, "Start round 1");
  });

  let answers = 0;
  await test.step("Answer each question with a date and Exhibit 1", async () => {
    const record = page.getByRole("log", { name: "Hearing transcript" });
    while (!roundIsOver() && answers < MOST_ANSWERS) {
      const before = await record.locator(":scope > *").count();
      await page.locator("textarea").fill(ANSWER);
      await send.click();
      answers += 1;
      // The round moves on (a reply, then the box is ready again) or ends (Between rounds opens).
      await expect
        .poll(
          async () => {
            if (roundIsOver()) return "over";
            if (await error.isVisible()) return "error";
            const replied = (await record.locator(":scope > *").count()) >= before + 2;
            return replied && (await send.isVisible()) && (await send.isEnabled()) ? "ready" : "waiting";
          },
          { message: `Answer ${answers}: no reply came back`, timeout: 90_000, intervals: [500] },
        )
        .not.toBe("waiting");
      // Once the round is over, Between rounds is the next step's to check
      if (roundIsOver()) break;
      await failOnError(page, `Answer ${answers}`);
    }
    expect(answers, "The round ended before the first answer").toBeGreaterThan(0);
    test.info().annotations.push({ type: "answers", description: `${answers}, ${roundIsOver() ? "and the round ended by itself" : "then the test ended the round"}` });
  });

  await test.step("End the round", async () => {
    if (!roundIsOver()) {
      await page.getByRole("button", { name: "More" }).click();
      await page.getByRole("button", { name: /^End the round/ }).click();
    }
    await expect.poll(roundIsOver, { message: "End the round: Between rounds didn't open", timeout: 30_000 }).toBe(true);
  });

  let scoreNotLive = false;
  await test.step("See the Clarity card and its caption, word for word", async () => {
    const caption = page.locator(".sb-clarity__caption");
    await expect(caption.or(error), "Clarity card: neither the score nor an error showed").toBeVisible({ timeout: 90_000 });
    // Until the score route (SB-55) is live, the site answers 404 and there's no score to see.
    // Delete this once it's live, so a missing route fails again.
    if (scoreStatus === 404 && (await error.isVisible())) {
      scoreNotLive = true;
      const note = "Stopped at the Clarity card: the score route isn't live yet (SB-55), so there's no score or hearing pack to check.";
      test.info().annotations.push({ type: "stopped", description: note });
      console.log(note);
      return;
    }
    await failOnError(page, "Clarity card");
    await expect(caption, "Clarity card: the caption isn't word for word").toHaveText(SCORE_CAPTION);
  });

  expect(signUps, "The smoke test must never make an account").toEqual([]);
  if (scoreNotLive) return;

  await test.step("Open the hearing pack", async () => {
    await page.getByRole("link", { name: "Get the hearing pack" }).click();
    await expect(page.getByText("Shadowbox hearing pack"), "Hearing pack: the pack didn't open").toBeVisible();
    await failOnError(page, "Hearing pack");
  });
});
