/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { c12Evidence } from "../../fixtures/c12-evidence";
import { registerOnboarded } from "../../fixtures/people";
import { openCommands, selectCommand } from "../../fixtures/power-k";
import { transitionsEnded, watchPage } from "../../fixtures/browser";
import { expectListPageQuiet } from "../../fixtures/issue-list-page";
import { answerTo, sentHeld } from "../../fixtures/requests";
import { expect, test } from "../../fixtures/test";
import { anotherTabSignsIn, bearer, emailFor } from "../../fixtures/auth";

test("C7: keyboard theme selection waits for confirmation, reports native refusal, then reloads only after success", async ({
  api,
  signedInPage,
  db,
  browserName,
}, info) => {
  const email = emailFor(info, "command-theme");
  const page = await signedInPage(await registerOnboarded(api, email));
  const watch = await watchPage(page);
  await page.goto("/settings/profile/preferences");
  await expect(page.getByRole("button", { name: "System Preference", exact: true })).toBeVisible();
  await page.evaluate(() => {
    document.documentElement.dataset.commandDocument = "original";
  });
  let refused = false;
  const path = "/api/v0/me/profile";
  await page.route(
    (url) => url.pathname === path,
    async (route) => {
      if (route.request().method() !== "PATCH" || refused) return route.fallback();
      refused = true;
      await route.fulfill({
        status: 503,
        contentType: "application/problem+json",
        body: JSON.stringify({ status: 503, code: "server_busy" }),
      });
    }
  );
  await openCommands(page);
  await selectCommand(page, /^Change interface theme$/);
  // Keep the real exit transition in progress so reopening cannot accidentally wait for unmount. Headless UI ends an
  // exit at once if, a frame after asking for data-closed, it finds no transition, and React may commit data-closed
  // later on a busy page: outline-offset moves from data-leave on, until data-closed's own transitions start and take
  // it out of the transition list (cancelling it), so neither a reversal nor the next exit waits on it.
  const panel = page.locator('[id^="headlessui-dialog-panel-"]');
  await transitionsEnded(panel);
  const slowExit = await page.addStyleTag({
    content:
      '[id^="headlessui-dialog-panel-"][data-leave] { transition-duration: 30s !important; outline-offset: 1px; } ' +
      '[id^="headlessui-dialog-panel-"]:not([data-leave]:not([data-closed])) ' +
      "{ transition-property: opacity, scale, translate !important; }",
  });
  expect((await answerTo(page, "PATCH", path, () => selectCommand(page, /^Dark$/))).status()).toBe(503);
  await expect(page.getByText("The server is busy. Please try again later.", { exact: true })).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  await expect(page.locator("html")).toHaveAttribute("data-command-document", "original");
  // Exercise both modifiers on every platform: cmdk also binds Control+K to Vim navigation.
  const reopenDuringExit = async (shortcut: "Control+k" | "Meta+k") => {
    await expect(panel).toHaveAttribute("data-leave", "");
    // Reopen during the exit's own transitions: a reversal before data-closed would wait out outline-offset's 30 s.
    await expect(panel).toHaveAttribute("data-closed", "");
    await selectCommand(page, /^Change interface theme$/);
    await expect(page.getByRole("option", { name: /^Change interface theme$/ })).toBeVisible();
    await page.keyboard.press(shortcut);
    await expect(page.getByRole("combobox")).toBeFocused();
    await expect(page.getByRole("combobox")).toHaveValue("");
    await expect(panel).not.toHaveAttribute("data-leave", "");
  };
  await reopenDuringExit("Control+k");
  await page.keyboard.press("Escape");
  await reopenDuringExit("Meta+k");
  await slowExit.evaluate((element) => {
    element.parentNode?.removeChild(element);
  });
  await selectCommand(page, /^Change interface theme$/);
  const held = await sentHeld(page, "PATCH", path, () => selectCommand(page, /^Dark$/));
  expect(held.body).toEqual({ theme: "dark" });
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  await expect(page.locator("html")).toHaveAttribute("data-command-document", "original");
  // Let the new document finish loading before Playwright's visibility probes can force its first layout.
  const [, confirmed] = await Promise.all([page.waitForEvent("load"), held.release()]);
  expect(confirmed.status()).toBe(200);
  await expect(page.locator("html")).not.toHaveAttribute("data-command-document", "original");
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await expect(page.getByRole("button", { name: "Dark", exact: true })).toBeVisible();
  await c12Evidence(page, "B21", "theme-confirmed-dark");
  expect(
    await db.query("SELECT p.theme FROM profiles p JOIN users u ON u.id=p.user_id WHERE u.email=$1", [email])
  ).toEqual([{ theme: "dark" }]);
  await expectListPageQuiet(page, watch, {
    failures: [`503 PATCH ${path}`],
    errors:
      browserName === "chromium" || browserName === "webkit"
        ? ["Failed to load resource: the server responded with a status of 503 (Service Unavailable)"]
        : [],
  });
});

test("C7: a real theme success from the previous login cannot recolor or reload the new session", async ({
  api,
  signedInPage,
  context,
}, info) => {
  const first = emailFor(info, "theme-first"),
    next = emailFor(info, "theme-next");
  const page = await signedInPage(await registerOnboarded(api, first));
  const other = await registerOnboarded(api, next);
  expect(
    (await api.PATCH("/api/v0/me/profile", { body: { theme: "light-contrast" }, headers: bearer(other.access_token) }))
      .response.status
  ).toBe(200);
  const watch = await watchPage(page);
  await page.goto("/settings/profile/preferences");
  await expect(page.getByRole("button", { name: "System Preference", exact: true })).toBeVisible();
  await openCommands(page);
  await selectCommand(page, /^Change interface theme$/);
  const held = await sentHeld(page, "PATCH", "/api/v0/me/profile", () => selectCommand(page, /^Dark$/));
  await anotherTabSignsIn(context, api, next);
  await expect(page.getByRole("button", { name: "Light high contrast", exact: true })).toBeVisible();
  await page.evaluate(() => {
    document.documentElement.dataset.commandDocument = "new-session";
  });
  const reload = page
    .waitForEvent("request", { predicate: (request) => request.isNavigationRequest(), timeout: 1000 })
    .then(
      () => true,
      () => false
    );
  expect((await held.release()).status()).toBe(200);
  expect(await reload).toBe(false);
  await expect(page.locator("html")).toHaveAttribute("data-command-document", "new-session");
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light-contrast");
  await c12Evidence(page, "B21", "old-theme-success-keeps-new-session");
  await expect(page.getByText("Theme updated", { exact: true })).toHaveCount(0);
  await expectListPageQuiet(page, watch);
});
