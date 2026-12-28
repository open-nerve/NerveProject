import { expect } from "@playwright/test";

import { expectArrival } from "../../fixtures/addresses";
import { expectInstalled } from "../../fixtures/assert/deployment";
import { password } from "../../fixtures/auth";
import { submitSignIn } from "../../fixtures/auth-pages";
import { watchPage } from "../../fixtures/browser";
import { composeTest as test } from "../../fixtures/compose";
import { saveProfileStep } from "../../fixtures/onboarding-pages";
import { answerTo } from "../../fixtures/requests";

// K14's page version (M8 design §2 K14; M8 P7b spec §2.7): on the example compose that README's install steps brought
// up, a person signs in to nerve in the browser, takes the onboarding and makes the first workspace there, under the
// production CSP the image serves (not the stories' test configuration). It runs through
// playwright.release-compose.config.ts only, on an image make image built, and shares its assertion with the API version
// (P6's rule 6); it runs locally at checkpoints and on a Linux runner in release-build.yml's runtime (check runs, with
// the image that job builds) and runtime-release (the upload path, with the release's image) (M8 P7b spec R13, M8 P7c
// spec §2.12).

test("K14 (page): following README, a person signs in to the example compose's nerve and makes the first workspace in the browser", async ({
  installed,
  page,
}) => {
  const { baseURL } = installed;
  const watch = await watchPage(page);

  // The first account, as README's nerve users create made it: signed in, it starts the onboarding.
  await page.goto(baseURL);
  expect(await submitSignIn(page, installed.email, password)).toBe(200);
  await expectArrival(page, `${baseURL}/onboarding`);
  await page.getByLabel("Name", { exact: true }).fill("Ada");
  expect(await saveProfileStep(page)).toBe(200);

  // The workspace step: a name and an address, for the person alone, which ends the onboarding in the workspace's home.
  await expect(page.getByText("Create your workspace", { exact: true })).toBeVisible();
  await page.locator("#name").fill("Installed");
  await page.locator("#slug").fill("installed");
  await page.getByRole("button", { name: "Just myself", exact: true }).click();
  const created = await answerTo(page, "POST", "/api/v0/workspaces", () =>
    page.getByRole("button", { name: "Create workspace", exact: true }).click()
  );
  expect(created.status()).toBe(201);
  await expectArrival(page, `${baseURL}/installed`);
  // The home's switcher names the workspace (the home's tour may open a dialog over it); the person moves on once the
  // page has finished loading.
  const switcher = page.getByRole("button", { name: "Open workspace switcher", exact: true, includeHidden: true });
  await expect(switcher).toContainText("Installed");
  await page.waitForLoadState("networkidle");

  // Nothing went wrong on the way: no API call failed or went to an older API, the production CSP blocked nothing, no
  // exception or rejection was left unhandled.
  expect(watch.apiFailures).toEqual([]);
  expect(watch.oldApiRequests).toEqual([]);
  expect(watch.cspViolations).toEqual([]);
  expect(watch.pageErrors).toEqual([]);

  await expectInstalled(installed.db, {
    email: installed.email,
    slug: "installed",
    name: "Installed",
    locale: installed.locale,
  });
});
