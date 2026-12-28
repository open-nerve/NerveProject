import type { Request } from "@playwright/test";

import { expectPreferences } from "../../fixtures/assert/identity";
import { anotherTabSignsIn, bearer, emailFor, registeredPAT } from "../../fixtures/auth";
import { deferred } from "../../fixtures/deferred";
import { expectQuietConsole, watchPage } from "../../fixtures/browser";
import { expectListBesideButton } from "../../fixtures/menus";
import { registerOnboarded } from "../../fixtures/people";
import { answerTo, holdAnswer } from "../../fixtures/requests";
import { expect, test } from "../../fixtures/test";

// A9, changing the preferences (M2 design 2), with the theme's list beside
// its button in both languages (7.7, 9.6).

test("A9 (page): the preferences page changes the theme, the language and the first day of the week, each list beside its button; they hold after a reload", async ({
  api,
  db,
  signedInPage,
}, testInfo) => {
  const email = emailFor(testInfo);
  const page = await signedInPage(await registerOnboarded(api, email));
  const watch = await watchPage(page);
  await page.goto("/settings/profile/preferences");

  await test.step("In English, the theme's list opens beside its button", async () => {
    // Dark: the page reloads itself to apply it.
    const theme = page.getByRole("button", { name: "System Preference" });
    await theme.click();
    await expectListBesideButton(page, theme);
    const reloaded = page.waitForEvent("load", { timeout: 10_000 });
    const themed = await answerTo(page, "PATCH", "/api/v0/me/profile", () =>
      page.getByRole("option", { name: "Dark", exact: true }).click()
    );
    expect(themed.status()).toBe(200);
    await reloaded;
    await expect(page.getByRole("button", { name: "Sunday" })).toBeVisible();
  });

  await test.step("The language: the page is in Chinese at once, the first day of the week too", async () => {
    const language = page.getByRole("button", { name: "English" });
    await language.click();
    await expectListBesideButton(page, language);
    const spoken = await answerTo(page, "PATCH", "/api/v0/me/profile", () =>
      page.getByRole("option", { name: "简体中文" }).click()
    );
    expect(spoken.status()).toBe(200);
    await expect(page.getByText("语言和时间")).toBeVisible();
    await expect(page.getByText("一周的第一天", { exact: true })).toBeVisible();
  });

  await test.step("In Chinese, the theme's list opens beside its button too", async () => {
    // Escape closes it, and the next click opens it again.
    const themeZh = page.getByRole("button", { name: "深色" });
    await themeZh.click();
    await expectListBesideButton(page, themeZh);
    await page.keyboard.press("Escape");
    await expect(page.getByRole("listbox")).toHaveCount(0);
    await themeZh.click();
    await expectListBesideButton(page, themeZh);
    await page.keyboard.press("Escape");
    await expect(page.getByRole("listbox")).toHaveCount(0);
  });

  await test.step("The time zone's list speaks Chinese: its search, and what it says when nothing matches", async () => {
    const timezone = page.getByRole("button", { name: "UTC" });
    await timezone.click();
    await expectListBesideButton(page, timezone);
    await page.getByPlaceholder("搜索").fill("no such place");
    await expect(page.getByText("未找到匹配项")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("listbox")).toHaveCount(0);
  });

  await test.step("The first day of the week, from the keyboard: Tab reaches its button from the language's", async () => {
    // An arrow opens its list beside it (Enter does not: it submits an enclosing form, as a native select's does),
    // the arrows move, Enter picks and closes it.
    const week = page.getByRole("button", { name: "星期日" });
    await page.getByRole("button", { name: "简体中文" }).focus();
    await page.keyboard.press("Tab");
    await expect(week).toBeFocused();
    await page.keyboard.press("ArrowDown");
    await expectListBesideButton(page, week);
    await expect(page.getByRole("option", { name: "星期日" })).toBeVisible();
    await page.keyboard.press("ArrowDown");
    const started = await answerTo(page, "PATCH", "/api/v0/me/profile", () => page.keyboard.press("Enter"));
    expect(started.status()).toBe(200);
    await expect(page.getByRole("listbox")).toHaveCount(0);
  });
  const weekMonday = page.getByRole("button", { name: "星期一" });
  await test.step("Space opens it again; Escape closes it, and the focus is back on its button", async () => {
    await expect(weekMonday).toBeFocused();
    await page.keyboard.press("Space");
    await expectListBesideButton(page, weekMonday);
    await page.keyboard.press("Escape");
    await expect(page.getByRole("listbox")).toHaveCount(0);
    await expect(weekMonday).toBeFocused();
  });
  await test.step("A click on the day already picked closes the list: it sends that day again", async () => {
    await weekMonday.click();
    await expectListBesideButton(page, weekMonday);
    const picked = page.getByRole("option", { selected: true });
    await expect(picked).toHaveText("星期一");
    const repicked = await answerTo(page, "PATCH", "/api/v0/me/profile", () => picked.click());
    expect(repicked.status()).toBe(200);
    expect(await repicked.json()).toMatchObject({ start_of_the_week: 1 });
    await expect(page.getByRole("listbox")).toHaveCount(0);
    await expectPreferences(db, email, { theme: "dark", language: "zh-CN", start_of_the_week: 1 });
  });
  await test.step("One change for each pick, the day picked again included; the time zone's search sent none", async () => {
    expect(watch.apiRequests.filter((request) => request.startsWith("PATCH "))).toEqual(
      Array(4).fill("PATCH /api/v0/me/profile")
    );
  });
  await test.step("After a reload, the page shows them all, in Chinese", async () => {
    await page.reload();
    await expect(page.getByRole("button", { name: "深色" })).toBeVisible();
    await expect(page.getByRole("button", { name: "简体中文" })).toBeVisible();
    await expect(page.getByRole("button", { name: "星期一" })).toBeVisible();
    expect(watch.apiFailures).toEqual([]);
    expect(watch.oldApiRequests).toEqual([]);
    expect(watch.pageErrors).toEqual([]);
  });
  await test.step("Three loads: the first, the theme's own reload, and the last", async () => {
    await expectQuietConsole(page, watch);
  });
});

/** Whether request is a change of the profile. */
const isProfileChange = (request: Request) =>
  request.method() === "PATCH" && new URL(request.url()).pathname === "/api/v0/me/profile";

test("A9 (page): two changes of the language in a row reach nerve one after the other; the page, nerve and a reload agree on the last", async ({
  api,
  db,
  signedInPage,
}, testInfo) => {
  const email = emailFor(testInfo);
  const tokens = await registerOnboarded(api, email);
  const page = await signedInPage(tokens);
  const watch = await watchPage(page);
  await page.goto("/settings/profile/preferences");
  const language = page.getByRole("button", { name: "English" });
  const html = page.locator("html");
  await expect(language).toBeVisible();
  const sent: string[] = [];
  const passed: string[] = [];
  const firstMayGo = deferred();
  await test.step("The languages of the changes the page sends, in order, and in the order they go on to nerve", async () => {
    // The first waits on its way until the test lets it go (M2 Codex review, 6).
    await page.route("**/api/v0/me/profile", async (route) => {
      if (!isProfileChange(route.request())) {
        await route.fallback();
        return;
      }
      const { language: lng } = route.request().postDataJSON() as { language: string };
      sent.push(lng);
      if (sent.length === 1) await firstMayGo.promise;
      passed.push(lng);
      await route.fallback();
    });
  });

  await test.step("简体中文: the change leaves the page and waits", async () => {
    // Until nerve answers it, the page is in English: English again.
    await language.click();
    const first = page.waitForRequest(isProfileChange, { timeout: 10_000 });
    await page.getByRole("option", { name: "简体中文" }).click();
    await first;
    await language.click();
    await page.getByRole("option", { name: "English" }).click();
  });
  await test.step("A request the page makes after the second choice, answered", async () => {
    // A change sent at that choice would have reached the route before it. The page holds the second change until
    // nerve has answered the first.
    expect(await page.evaluate(async () => (await fetch("/api/v0/instance")).status)).toBe(200);
    expect(sent).toEqual(["zh-CN"]);
  });

  await test.step("The first goes on to nerve; once it is answered, the second goes", async () => {
    const second = page.waitForResponse(
      (response) =>
        isProfileChange(response.request()) &&
        (response.request().postDataJSON() as { language: string }).language === "en",
      { timeout: 10_000 }
    );
    firstMayGo.resolve();
    expect((await second).status()).toBe(200);
    expect(passed).toEqual(["zh-CN", "en"]);
  });

  await test.step("The page, nerve and a reload agree on the last choice: English", async () => {
    await expect(page.getByText("Language & Time")).toBeVisible();
    await expect(html).toHaveAttribute("lang", "en");
    await expectPreferences(db, email, { theme: "system", language: "en", start_of_the_week: 0 });
    const read = await api.GET("/api/v0/me/profile", { headers: bearer(tokens.access_token) });
    expect(read.data?.language).toBe("en");
    await page.reload();
    await expect(page.getByText("Language & Time")).toBeVisible();
    await expect(language).toBeVisible();
    await expect(html).toHaveAttribute("lang", "en");
    expect(watch.apiRequests.filter((request) => request.startsWith("PATCH "))).toEqual(
      Array(2).fill("PATCH /api/v0/me/profile")
    );
    expect(watch.apiFailures).toEqual([]);
    expect(watch.oldApiRequests).toEqual([]);
    expect(watch.pageErrors).toEqual([]);
  });
  await test.step("Two loads: the first and the reload", async () => {
    await expectQuietConsole(page, watch);
  });
});

/** nerve's answer when it cannot make a change, as a problem of status and code: the page says why by the code. */
const refusal = (status: number, title: string, code: string) => ({
  status,
  contentType: "application/problem+json",
  body: JSON.stringify({ type: "about:blank", title, status, code }),
});

test("A9 (page): a refused change leaves the page as nerve has it", async ({ api, db, signedInPage }, testInfo) => {
  const email = emailFor(testInfo);
  const page = await signedInPage(await registerOnboarded(api, email));
  const watch = await watchPage(page);
  await page.goto("/settings/profile/preferences");
  const language = page.getByRole("button", { name: "English" });
  const theme = page.getByRole("button", { name: "System Preference" });
  const html = page.locator("html");
  await expect(language).toBeVisible();
  await expect(theme).toBeVisible();
  await expect(html).toHaveAttribute("lang", "en");
  await expect(html).toHaveAttribute("data-theme", "light");
  await page.evaluate(() => {
    (window as unknown as { beforeRefusals?: true }).beforeRefusals = true;
  });
  // nerve refuses the next two changes of the profile: first as a server error, then as busy.
  const refusals = [
    refusal(500, "Internal Server Error", "internal_error"),
    refusal(503, "Service Unavailable", "server_busy"),
  ];
  await page.route("**/api/v0/me/profile", (route) => {
    const next = route.request().method() === "PATCH" ? refusals.shift() : undefined;
    return next ? route.fulfill(next) : route.fallback();
  });

  // The language: 简体中文 refused; the page stays in English, its button says English, and the toast says why.
  await language.click();
  const spoken = await answerTo(page, "PATCH", "/api/v0/me/profile", () =>
    page.getByRole("option", { name: "简体中文" }).click()
  );
  expect(spoken.status()).toBe(500);
  await expect(page.getByText("Something went wrong on the server. Please try again.")).toBeVisible();
  await expect(language).toBeVisible();
  await expect(page.getByText("Language & Time")).toBeVisible();

  // The theme: Dark refused; the page keeps its theme, says why, and does not reload.
  await expect(theme).toBeVisible();
  await theme.click();
  const themed = await answerTo(page, "PATCH", "/api/v0/me/profile", () =>
    page.getByRole("option", { name: "Dark", exact: true }).click()
  );
  expect(themed.status()).toBe(503);
  await expect(page.getByText("The server is busy. Please try again later.")).toBeVisible();
  await expect(html).toHaveAttribute("data-theme", "light");
  await expect(theme).toBeVisible();

  // Both refusals behind it, the page is as nerve has it: in English, in its theme, never reloaded.
  await expect(html).toHaveAttribute("lang", "en");
  await expect(page.getByText("Language & Time")).toBeVisible();
  await expect(language).toBeVisible();
  expect(await page.evaluate(() => (window as unknown as { beforeRefusals?: true }).beforeRefusals)).toBe(true);
  await expectPreferences(db, email, { theme: "system", language: "en", start_of_the_week: 0 });
  expect(watch.apiFailures).toEqual(["500 PATCH /api/v0/me/profile", "503 PATCH /api/v0/me/profile"]);
  expect(watch.oldApiRequests).toEqual([]);
  expect(watch.pageErrors).toEqual([]);
  // One load; the browser's report of each refusal.
  await expectQuietConsole(page, watch, {
    errors: [
      "Failed to load resource: the server responded with a status of 500 (Internal Server Error)",
      "Failed to load resource: the server responded with a status of 503 (Service Unavailable)",
    ],
  });
});

test("A9 (page): a theme change nerve answers after the tab followed another account's sign-in leaves that account's page: its theme, no reload", async ({
  api,
  context,
  db,
  signedInPage,
}, testInfo) => {
  const x = emailFor(testInfo, "x");
  const y = emailFor(testInfo, "y");
  const tabA = await signedInPage(await registerOnboarded(api, x));
  const watch = await watchPage(tabA);
  const html = tabA.locator("html");
  const theme = tabA.getByRole("button", { name: "System Preference", exact: true });
  await test.step("Y's theme is one X does not pick: the page shows it once the tab follows Y", async () => {
    const { response } = await api.PATCH("/api/v0/me/profile", {
      body: { theme: "light-contrast" },
      headers: bearer((await registerOnboarded(api, y)).access_token),
    });
    expect(response.status).toBe(200);
    await tabA.goto("/settings/profile/preferences");
    await expect(theme).toBeVisible();
    await expect(html).toHaveAttribute("data-theme", "light");
  });

  const release = await test.step("X picks Dark; nerve makes the change, and its answer waits", async () => {
    const release = await holdAnswer(tabA, "PATCH", "/api/v0/me/profile");
    await theme.click();
    const sent = tabA.waitForRequest(
      (request) => request.method() === "PATCH" && new URL(request.url()).pathname === "/api/v0/me/profile",
      { timeout: 10_000 }
    );
    await tabA.getByRole("option", { name: "Dark", exact: true }).click();
    await sent;
    return release;
  });
  await test.step("Tab B keeps a sign-in of Y as the token manager does; tab A follows, and shows Y's theme", async () => {
    await anotherTabSignsIn(context, api, y);
    await expect(tabA.getByRole("button", { name: "Light high contrast", exact: true })).toBeVisible();
    await expect(html).toHaveAttribute("data-theme", "light-contrast");
  });

  const reloaded = await test.step("nerve's answer to X's change reaches tab A", async () => {
    // A reload would start a navigation of tab A at once: the change's continuation runs as its answer settles it,
    // which is also what shows the success toast; the window of 2 s after the release, most of it after the toast,
    // is two orders of magnitude longer than the moment the browser takes to start one. The document of before the
    // release must still be there too.
    await tabA.evaluate(() => {
      (window as unknown as { beforeRelease?: true }).beforeRelease = true;
    });
    const reloaded = tabA
      .waitForEvent("request", { predicate: (request) => request.isNavigationRequest(), timeout: 2_000 })
      .then(
        () => true,
        () => false
      );
    const answered = await answerTo(tabA, "PATCH", "/api/v0/me/profile", release);
    expect(answered.status()).toBe(200);
    return reloaded;
  });
  await test.step("The change succeeded, as X's, and says so", async () => {
    // The page does not reload for it, so the toast does not say it will (counted at once: the toast's title and
    // message show together, and a retrying check would pass once it goes).
    await expect(tabA.getByText("Theme updated", { exact: true })).toBeVisible();
    expect(await tabA.getByText("Reloading to apply changes...").count()).toBe(0);
    expect(await reloaded).toBe(false);
    expect(await tabA.evaluate(() => (window as unknown as { beforeRelease?: true }).beforeRelease)).toBe(true);
    await expect(html).toHaveAttribute("data-theme", "light-contrast");
    await expect(tabA.getByRole("button", { name: "Light high contrast", exact: true })).toBeVisible();
  });

  await test.step("nerve holds X's change; Y's theme is as it was", async () => {
    await expectPreferences(db, x, { theme: "dark", language: "en", start_of_the_week: 0 });
    await expectPreferences(db, y, { theme: "light-contrast", language: "en", start_of_the_week: 0 });
    expect(watch.apiFailures).toEqual([]);
    expect(watch.oldApiRequests).toEqual([]);
    expect(watch.pageErrors).toEqual([]);
  });
  await test.step("One load of tab A", async () => {
    await expectQuietConsole(tabA, watch);
  });
});

test("A9 (API): a personal access token changes the theme, the language and the first day of the week", async ({
  api,
  db,
}, testInfo) => {
  const email = emailFor(testInfo);
  const pat = await registeredPAT(api, email);
  const change = { theme: "dark", language: "zh-CN", start_of_the_week: 1 } as const;

  const { data, response } = await api.PATCH("/api/v0/me/profile", { body: change, headers: bearer(pat.token) });

  expect(response.status).toBe(200);
  expect(data).toMatchObject(change);
  await expectPreferences(db, email, change);
  const read = await api.GET("/api/v0/me/profile", { headers: bearer(pat.token) });
  expect(read.data).toEqual(data);
});
