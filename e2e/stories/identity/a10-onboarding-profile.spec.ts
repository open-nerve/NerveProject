import type { Page } from "@playwright/test";

import { expectArrival } from "../../fixtures/addresses";
import { accountOf, expectProfileStepTaken, onboardingStepsOf } from "../../fixtures/assert/identity";
import { submitSignUp } from "../../fixtures/auth-pages";
import { bearer, emailFor, password, register, registeredPAT } from "../../fixtures/auth";
import { expectQuietConsole, watchPage, type PageWatch } from "../../fixtures/browser";
import type { Database } from "../../fixtures/db";
import { saveProfileStep } from "../../fixtures/onboarding-pages";
import { answerTo } from "../../fixtures/requests";
import { expect, test } from "../../fixtures/test";

// A10, the profile step of onboarding (M2 design 2).

/**
 * Takes the profile step that page shows the new account of email, a lowercased address: the step saves
 * the name, and nothing went wrong on the page since watch began.
 */
async function takeProfileStep(page: Page, watch: PageWatch, db: Database, email: string): Promise<void> {
  await expect(page.getByText("Create your profile.")).toBeVisible();
  const stepsBefore = await onboardingStepsOf(db, email);
  await page.getByLabel("Name", { exact: true }).fill("Ada");
  expect(await saveProfileStep(page)).toBe(200);

  // The next step shows; nerve has the name and the one step done.
  await expect(page.getByText("Create your workspace", { exact: true })).toBeVisible();
  await expectProfileStepTaken(db, email, "Ada", stepsBefore);
  // Nothing went wrong on the way (M2 design 3.1): no API call failed, none went to an older API, such as
  // M3's workspaces and invitations, no exception or rejection was left unhandled, the CSP blocked
  // nothing, the console has no error or warning.
  expect(watch.apiFailures).toEqual([]);
  expect(watch.oldApiRequests).toEqual([]);
  expect(watch.pageErrors).toEqual([]);
  expect(watch.cspViolations).toEqual([]);
  await expectQuietConsole(page, watch);
}

test("A10 (page): a new account's first visit of /onboarding goes well, and its profile step saves the name", async ({
  api,
  db,
  signedInPage,
}, testInfo) => {
  const email = emailFor(testInfo);
  const page = await signedInPage(await register(api, email));
  const watch = await watchPage(page);

  // A full load: /onboarding mounts before the app has the account.
  await page.goto("/onboarding");
  await takeProfileStep(page, watch, db, email);
});

test("A10 (page): a name nerve refuses keeps the profile step, which says why under the name", async ({
  api,
  db,
  signedInPage,
}, testInfo) => {
  const email = emailFor(testInfo);
  const page = await signedInPage(await register(api, email));
  const watch = await watchPage(page);
  await page.goto("/onboarding");
  await expect(page.getByText("Create your profile.")).toBeVisible();
  const before = await accountOf(db, email);
  const stepsBefore = await onboardingStepsOf(db, email);

  // The rules of the name are nerve's (M2 design 4.2): a web address in it is refused, and the step stays.
  await page.getByLabel("Name", { exact: true }).fill("Ada example.com");
  const refused = await answerTo(page, "PATCH", "/api/v0/me", () =>
    page.getByRole("button", { name: "Continue", exact: true }).click()
  );
  expect(refused.status()).toBe(422);
  const nameBlock = page
    .locator("div", { has: page.getByLabel("Name", { exact: true }) })
    .filter({ has: page.locator("label") })
    .last();
  await expect(nameBlock.getByText("Must not contain a web address")).toBeVisible();
  // the name refused takes the focus, its message its description
  const name = page.getByLabel("Name", { exact: true });
  await expect(name).toBeFocused();
  await expect(name).toHaveAccessibleDescription("Must not contain a web address");
  await expect(page.getByText("Some fields are not valid.")).toHaveCount(0);
  await expect(page.getByText("Create your profile.")).toBeVisible();
  expect(await accountOf(db, email)).toEqual(before);
  expect(await onboardingStepsOf(db, email)).toEqual(stepsBefore);

  expect(watch.apiFailures).toEqual(["422 PATCH /api/v0/me"]);
  expect(watch.oldApiRequests).toEqual([]);
  expect(watch.pageErrors).toEqual([]);
  await expectQuietConsole(page, watch, {
    errors: ["Failed to load resource: the server responded with a status of 422 (Unprocessable Entity)"],
  });
});

test("A10 (page): signing up goes on to /onboarding within the app, which asks no older API", async ({
  page,
  db,
}, testInfo) => {
  const email = emailFor(testInfo);
  const watch = await watchPage(page);

  await page.goto("/sign-up");
  expect(await submitSignUp(page, email, password)).toBe(201);
  // The app goes on by itself once it has the new account, so /onboarding mounts with the account there:
  // the document is still the one loaded for /sign-up.
  await expectArrival(page, "/onboarding");
  expect(await page.evaluate(() => performance.getEntriesByType("navigation").map((entry) => entry.name))).toEqual([
    new URL("/sign-up", page.url()).href,
  ]);
  await takeProfileStep(page, watch, db, email);
});

test("A10 (API): the profile step sets the name and one step, which the others keep beside", async ({
  api,
  db,
}, testInfo) => {
  const email = emailFor(testInfo);
  const pat = await registeredPAT(api, email);

  // Another step is done already, so keeping it differs from resetting it
  // to its default.
  const joined = await api.PATCH("/api/v0/me/profile", {
    body: { onboarding_step: { workspace_join: true } },
    headers: bearer(pat.token),
  });
  expect(joined.response.status).toBe(200);
  const stepsBefore = await onboardingStepsOf(db, email);

  // The name, then the step: one key, merged in, the other three keep their values.
  const named = await api.PATCH("/api/v0/me", { body: { first_name: "Ada" }, headers: bearer(pat.token) });
  expect(named.response.status).toBe(200);
  const stepped = await api.PATCH("/api/v0/me/profile", {
    body: { onboarding_step: { profile_complete: true } },
    headers: bearer(pat.token),
  });
  expect(stepped.response.status).toBe(200);
  await expectProfileStepTaken(db, email, "Ada", stepsBefore);
  const merged = await onboardingStepsOf(db, email);

  // An unknown key, here misspelt, breaks the contract: the platform's 400,
  // and nothing changes.
  const unknown = await api.PATCH("/api/v0/me/profile", {
    body: { onboarding_step: { profile_completed: true } },
    headers: bearer(pat.token),
  });
  expect(unknown.response.status).toBe(400);
  expect(unknown.error?.errors?.map((e) => ({ field: e.field, code: e.code }))).toEqual([
    { field: "onboarding_step.profile_completed", code: "not_allowed" },
  ]);
  expect(await onboardingStepsOf(db, email)).toEqual(merged);
});

test("A10 (API): onboarding_step twice is the platform's 400, whatever the other one holds, and nothing changes", async ({
  api,
  db,
  request,
}, testInfo) => {
  const email = emailFor(testInfo);
  const pat = await registeredPAT(api, email);
  const stepsBefore = await onboardingStepsOf(db, email);
  // The body as written, byte for byte: an object of the typed client cannot hold a key twice.
  const send = async (body: string) => {
    const response = await request.patch("/api/v0/me/profile", {
      data: body,
      headers: { ...bearer(pat.token), "Content-Type": "application/json" },
    });
    const problem = (await response.json()) as { code: string; errors?: { field: string; code: string }[] };
    return {
      status: response.status(),
      code: problem.code,
      errors: problem.errors?.map(({ field, code }) => ({ field, code })),
    };
  };

  // WORKSPACE_INVITE is not a step: the platform's 400.
  expect(await send('{"onboarding_step":{"WORKSPACE_INVITE":true}}')).toEqual({
    status: 400,
    code: "bad_request",
    errors: [{ field: "onboarding_step.WORKSPACE_INVITE", code: "not_allowed" }],
  });
  // The same, and onboarding_step again, empty (M2 Codex review, Critical 1): a decoder that merges the two would
  // take WORKSPACE_INVITE for workspace_invite. The body can be read two ways, which is a 400 before any reading.
  expect(await send('{"onboarding_step":{"WORKSPACE_INVITE":true},"onboarding_step":{}}')).toEqual({
    status: 400,
    code: "bad_request",
    errors: [{ field: "onboarding_step", code: "duplicate" }],
  });
  expect(await onboardingStepsOf(db, email)).toEqual(stepsBefore);
});
