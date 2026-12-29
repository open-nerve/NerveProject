import { expectArrival } from "../../fixtures/addresses";
import { createLabel } from "../../fixtures/api";
import { themeOf } from "../../fixtures/assert/identity";
import { storedRows } from "../../fixtures/assert/stored";
import { anotherTabSignsIn, bearer, emailFor } from "../../fixtures/auth";
import { transitionsEnded, watchPage } from "../../fixtures/browser";
import { openIssueDetail } from "../../fixtures/issue-detail-page";
import { expectListPageQuiet, issueListProject } from "../../fixtures/issue-list-page";
import { createIssue } from "../../fixtures/issues";
import { cancelButton, deleteButton } from "../../fixtures/locators/controls";
import { issueTitle } from "../../fixtures/locators/issue-detail";
import { registerOnboarded } from "../../fixtures/people";
import { openCommands, selectCommand } from "../../fixtures/power-k";
import { answerTo, sentHeld } from "../../fixtures/requests";
import { createState } from "../../fixtures/states";
import { expect, test } from "../../fixtures/test";

// The commands of the palette and of the top navigation's search: the ones a work item offers, one that takes several
// values, and the theme.

test("C7: empty-query commands use the current issue, Chinese state selection respects IME, and deletion keeps its confirmation and focus", async ({
  api,
  page,
  db,
}, info) => {
  const seed = await issueListProject(api, info);
  const state = await createState(api, seed.member.token, seed.project.id, {
    name: "处理中",
    color: "#333333",
    group: "started",
  });
  const issue = await createIssue(api, seed.member.token, seed.project.id, { name: "Command target" });
  const watch = await openIssueDetail(page, seed, issue);
  const title = issueTitle(page);
  await title.focus();
  await openCommands(page);
  await selectCommand(page, /^Change state/);
  const input = page.getByRole("combobox");
  await input.fill("处理");
  await expect(page.getByRole("option", { name: "处理中", exact: true })).toBeVisible();
  const path = `/api/v0/issues/${issue.id}`;
  const writes = () => watch.apiRequests.filter((item) => item === `PATCH ${path}`);
  await input.dispatchEvent("keydown", { key: "Enter", isComposing: true, bubbles: true });
  await expect(input).toHaveValue("处理");
  expect(writes()).toHaveLength(0);
  const held = await sentHeld(page, "PATCH", path, () => selectCommand(page, /^处理中$/));
  expect(held.body).toEqual({ state_id: state.id });
  await expect(page.getByRole("combobox")).toHaveCount(0);
  await expect(page.getByText("处理中", { exact: true })).toHaveCount(0);
  expect((await held.release()).status()).toBe(200);
  await expect(page.getByRole("combobox")).toHaveCount(0);
  await expect
    .poll(async () => (await storedRows(db, "issues", { id: issue.id }, "state_id"))[0]?.state_id)
    .toBe(state.id);
  await title.focus();
  await openCommands(page);
  await selectCommand(page, /^Delete/);
  const dialog = page.getByRole("dialog", { name: "Delete Work item", exact: true });
  await expect(dialog).toHaveCount(1);
  await expect(cancelButton(dialog)).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(title).toBeFocused();
  expect(watch.apiRequests.filter((item) => item === `DELETE ${path}`)).toHaveLength(0);
  await openCommands(page);
  await selectCommand(page, /^Delete/);
  const deletion = await sentHeld(page, "DELETE", path, () => deleteButton(dialog).click());
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(1);
  expect((await deletion.release()).status()).toBe(204);
  await expectArrival(page, seed.path);
  expect(watch.apiRequests.filter((item) => item === `DELETE ${path}`)).toHaveLength(1);
  expect(watch.requestUrls.filter((url) => new URL(url).pathname.endsWith("/search"))).toEqual([]);
  await expectListPageQuiet(page, watch);
});

test("C7: top navigation keeps a multi-select command open for confirmed label changes and respects IME", async ({
  api,
  page,
  db,
}, info) => {
  const seed = await issueListProject(api, info);
  const [alpha, beta] = await Promise.all([
    createLabel(api, seed.member.token, seed.project.id, { name: "Alpha label" }),
    createLabel(api, seed.member.token, seed.project.id, { name: "Beta label" }),
  ]);
  const issue = await createIssue(api, seed.member.token, seed.project.id, { name: "Top command labels" });
  const watch = await openIssueDetail(page, seed, issue);
  const input = page.getByPlaceholder("Search commands...", { exact: true });
  await input.click();
  await selectCommand(page, /^Add labels/, input);
  await input.fill("Alpha");
  const path = `/api/v0/issues/${issue.id}`;
  await input.dispatchEvent("keydown", { key: "Enter", isComposing: true, bubbles: true });
  expect(watch.apiRequests.filter((item) => item === `PATCH ${path}`)).toHaveLength(0);
  const first = await sentHeld(page, "PATCH", path, () => selectCommand(page, /^Alpha label$/, input));
  try {
    expect(first.body).toEqual({ add_label_ids: [alpha.id] });
    await expect(page.getByRole("option", { name: "Alpha label", exact: true })).toBeVisible();
  } finally {
    expect((await first.release()).status()).toBe(200);
  }
  await expect
    .poll(async () =>
      (await storedRows(db, "issue_labels", { issue_id: issue.id, deleted: false }, "id")).map((row) => row.id)
    )
    .toEqual([alpha.id]);
  await input.fill("Beta");
  const second = await sentHeld(page, "PATCH", path, () => selectCommand(page, /^Beta label$/, input));
  try {
    expect(second.body).toEqual({ add_label_ids: [beta.id] });
    await expect(page.getByRole("option", { name: "Beta label", exact: true })).toBeVisible();
  } finally {
    expect((await second.release()).status()).toBe(200);
  }
  await expect
    .poll(async () =>
      (await storedRows(db, "issue_labels", { issue_id: issue.id, deleted: false }, "id")).map((row) => row.id)
    )
    .toEqual([alpha.id, beta.id].toSorted());
  await expect(page.getByRole("option", { name: "Beta label", exact: true })).toBeVisible();
  // as in the palette, Escape empties the search first, and closes the panel once it is empty
  await input.press("Escape");
  await expect(input).toHaveValue("");
  await expect(page.locator("[cmdk-list]")).toHaveCount(1);
  await input.press("Escape");
  await expect(page.locator("[cmdk-list]")).toHaveCount(0);
  expect(watch.apiRequests.filter((item) => item === `PATCH ${path}`)).toHaveLength(2);
  await input.click();
  await expect(page.getByRole("option", { name: /^Add labels/ })).toBeVisible();
  await input.press("Backspace");
  await expect(page.getByRole("option", { name: /^Add labels/ })).toHaveCount(0);
  await input.press("Escape");
  await input.click();
  await expect(page.getByRole("option", { name: /^Add labels/ })).toBeVisible();
  await input.press("Escape");
  await expectListPageQuiet(page, watch);
});

test("C7: commands and labels picked by the pointer leave the focus in the search, where what is typed next goes", async ({
  api,
  page,
}, info) => {
  const seed = await issueListProject(api, info);
  await createLabel(api, seed.member.token, seed.project.id, { name: "Alpha label" });
  await createLabel(api, seed.member.token, seed.project.id, { name: "Beta label" });
  const issue = await createIssue(api, seed.member.token, seed.project.id, { name: "Labels by the pointer" });
  const watch = await openIssueDetail(page, seed, issue);
  const top = page.getByPlaceholder("Search commands...", { exact: true });
  const labels = (name: string | RegExp) => page.getByRole("option", { name, exact: true });
  for (const [host, search] of [
    ["the top navigation's box", top],
    ["the palette", page.getByRole("combobox")],
  ] as const) {
    await test.step(host, async () => {
      if (search === top) await top.click();
      else await openCommands(page);
      await labels(/^Add labels/).click();
      await expect(search).toBeFocused();
      const picked = await answerTo(page, "PATCH", `/api/v0/issues/${issue.id}`, () => labels("Alpha label").click());
      expect(picked.status()).toBe(200);
      await page.keyboard.type("Beta");
      await expect(search).toHaveValue("Beta");
      await expect(labels(/label$/)).toHaveText(["Beta label"]);
      // A right press selects the word under it on macOS, where a row that may be selected takes what is typed next.
      await labels("Beta label").getByText("Beta label", { exact: true }).click({ button: "right" });
      await page.keyboard.type(" label");
      await expect(search).toHaveValue("Beta label");
      await expect(labels("Beta label")).toHaveCSS("user-select", "none");
      await page.keyboard.press("Escape");
      await page.keyboard.press("Escape");
      await expect(page.getByRole("option")).toHaveCount(0);
    });
  }
  await expectListPageQuiet(page, watch);
});

test.describe("on a touch screen with a keyboard", () => {
  test.use({ hasTouch: true });

  test("C7: the palette has the focus in its search as it opens, and as it opens again while it closes", async ({
    api,
    page,
  }, info) => {
    const seed = await issueListProject(api, info);
    const issue = await createIssue(api, seed.member.token, seed.project.id, { name: "Typed on a tablet" });
    const watch = await openIssueDetail(page, seed, issue);
    expect(await page.evaluate(() => window.matchMedia("(pointer: coarse)").matches)).toBe(true);
    await openCommands(page);
    await page.keyboard.type("state");
    await expect(page.getByRole("combobox")).toHaveValue("state");
    // the first Escape empties the search, the second closes the palette
    await page.keyboard.press("Escape");
    await expect(page.getByRole("combobox")).toHaveValue("");
    await page.keyboard.press("Escape");
    await page.keyboard.press("ControlOrMeta+k");
    await page.keyboard.type("again");
    await expect(page.getByRole("combobox")).toHaveValue("again");
    await expectListPageQuiet(page, watch);
  });
});

test("C7: the palette's search names its selected row to a screen reader, as it opens and as the search leaves others", async ({
  api,
  page,
}, info) => {
  const seed = await issueListProject(api, info);
  const issue = await createIssue(api, seed.member.token, seed.project.id, { name: "Told of rows" });
  const watch = await openIssueDetail(page, seed, issue);
  await openCommands(page);
  const search = page.getByRole("combobox");
  /** Waits for the search to name a row that is selected, and gives its text. */
  const told = async () => {
    await expect
      .poll(async () => {
        const id = await search.getAttribute("aria-activedescendant");
        return id && page.locator(`[id="${id}"]`).getAttribute("aria-selected");
      })
      .toBe("true");
    return page.locator('[role="option"][aria-selected="true"]').innerText();
  };
  const first = await told();
  await selectCommand(page, /^Change state/);
  const second = await told();
  await search.fill("Done");
  await expect(page.getByRole("option")).toHaveText(["Done"]);
  expect([first === second, await told()]).toEqual([false, "Done"]);
  await expectListPageQuiet(page, watch);
});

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
  expect(await themeOf(db, email)).toEqual([{ theme: "dark" }]);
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
  await expect(page.getByText("Theme updated", { exact: true })).toHaveCount(0);
  await expectListPageQuiet(page, watch);
});
