import type { Route } from "@playwright/test";
import { createProject, createWorkspace, slugFor } from "../../fixtures/api";
import { createPAT, emailFor, shownNameOf } from "../../fixtures/auth";
import { expectQuietConsole, transitionsEnded, watchPage } from "../../fixtures/browser";
import { dismissToasts } from "../../fixtures/toasts";
import { turnCycles } from "../../fixtures/cycle-pages";
import {
  closedByComposingEscape,
  closedByEscape,
  closedWithin,
  composingKey,
  hiddenWithin,
  modalDialog,
  pageBehindHidden,
} from "../../fixtures/dialogs";
import { tabCycle } from "../../fixtures/keys";
import { deleteButton } from "../../fixtures/locators/controls";
import { turnModules } from "../../fixtures/module-pages";
import { namedPerson, registerOnboarded } from "../../fixtures/people";
import { openCommands, selectCommand } from "../../fixtures/power-k";
import { problem } from "../../fixtures/requests";
import { chooseByKeyboard } from "../../fixtures/menus";
import { expect, test } from "../../fixtures/test";

// S6, the modal dialogs the workspace's pages open that no other story does (M3 closeout: every dialog is ModalCore,
// Headless UI's Dialog, which makes the page behind it inert and hidden while it is open): the command palette, its
// list of keyboard shortcuts, and a dialog opened over another, the settings dialog's revoke dialog.

test("S6 (page): the command palette and its list of keyboard shortcuts are modal dialogs", async ({
  api,
  signedInPage,
}, testInfo) => {
  const tokens = await registerOnboarded(api, emailFor(testInfo));
  const slug = slugFor(testInfo);
  await createWorkspace(api, tokens.access_token, { name: "Acme", slug });
  const page = await signedInPage(tokens);
  const watch = await watchPage(page);
  await page.goto(`/${slug}/projects`);
  await expect(page.getByRole("button", { name: "Add Project", exact: true })).toBeVisible();

  await test.step("The palette: its search has the focus, and Tab goes round what it holds", async () => {
    // An Escape that ends an input method's composition in the search is the method's: the palette, which an
    // Escape in its empty search closes, stays open.
    await page.keyboard.press("ControlOrMeta+k");
    await expect(modalDialog(page).getByRole("combobox")).toBeFocused();
    expect(await closedByComposingEscape(modalDialog(page).getByRole("combobox"))).toBe(false);
    expect(await pageBehindHidden(page)).toBe(true);
    const stops = await tabCycle(page, modalDialog(page));
    expect(stops.filter((stop) => stop.startsWith("outside: "))).toEqual([]);
  });
  // A page of the palette (the first day of the week): a Backspace in its empty search goes back, but one that ends a
  // composition there is the method's, and the page stays.
  const paletteSearch = modalDialog(page).getByRole("combobox");
  await test.step("Nonempty root text searches work items; commands remain keyboard-selectable from the empty root", async () => {
    await selectCommand(page, /^Change first day of week/);
    const monday = modalDialog(page).getByRole("option", { name: "Monday", exact: true });
    await expect(monday).toBeVisible();
    const left = hiddenWithin(monday);
    await composingKey(paletteSearch, "Backspace");
    expect(await left).toBe(false);
    await page.keyboard.press("Backspace");
    await expect(monday).toHaveCount(0);
    expect(await closedByEscape(page)).toBe(true);
    expect(await pageBehindHidden(page)).toBe(false);
  });

  await test.step("The shortcuts, named by their title alone", async () => {
    // From its search Tab goes to its list, which scrolls, then to its close button, named, and round; no stop
    // outside it.
    await page.keyboard.press("ControlOrMeta+/");
    await expect(modalDialog(page)).toHaveAccessibleName("Keyboard shortcuts");
    const search = page.getByRole("textbox", { name: "Search for shortcuts" });
    await expect(search).toBeFocused();
    expect(await pageBehindHidden(page)).toBe(true);
    const shortcutStops = await tabCycle(page, modalDialog(page), 4);
    expect(shortcutStops).toHaveLength(3);
    expect(shortcutStops[0]).toMatch(/^Work item actions/);
    expect(shortcutStops.slice(1)).toEqual(["Close", "Search for shortcuts"]);
  });
  await test.step("ModalCore's timing is its enter's and its leave's alone", async () => {
    // Opened, the panel keeps the default 150 ms, as a caller's own transition keeps its own
    const panel = modalDialog(page).locator('[id^="headlessui-dialog-panel"]');
    await transitionsEnded(panel);
    await expect(panel).toHaveCSS("transition-duration", "0.15s");
    expect(await closedByEscape(page)).toBe(true);
    expect(await pageBehindHidden(page)).toBe(false);
  });

  await test.step(`The help menu's "Keyboard shortcuts", chosen by the keyboard, opens the list too`, async () => {
    // The item is the menu's own, no button within it.
    const help = page.getByRole("button", { name: "Help", exact: true });
    await help.focus();
    await chooseByKeyboard(page, help, "Keyboard shortcuts");
    await expect(modalDialog(page)).toHaveAccessibleName("Keyboard shortcuts");
    expect(await closedByEscape(page)).toBe(true);
  });

  await test.step("The palette's command that copies the page's address", async () => {
    await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
    await page.keyboard.press("ControlOrMeta+k");
    await selectCommand(page, /^Copy current page URL/);
    await expect(page.getByText("Current page URL copied to clipboard.")).toBeVisible();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(page.url());
    expect([watch.apiFailures, watch.oldApiRequests, watch.pageErrors]).toEqual([[], [], []]);
    await expectQuietConsole(page, watch);
  });
});

// A dialog opened over another, the revoke dialog over the settings dialog of the user menu: the settings dialog is
// inert and hidden behind it; Escape closes the top one alone, the focus back where it was, then its tooltip, then the
// other.
test("S6 (page): a dialog opened over another keeps the focus and Escape its own", async ({
  api,
  signedInPage,
}, testInfo) => {
  const email = emailFor(testInfo);
  const tokens = await registerOnboarded(api, email);
  const slug = slugFor(testInfo);
  await createWorkspace(api, tokens.access_token, { name: "Acme", slug });
  await createPAT(api, tokens.access_token, { label: "deploy" });
  const page = await signedInPage(tokens);
  const watch = await watchPage(page);
  await page.goto(`/${slug}/projects`);

  await page
    .getByRole("button", { name: shownNameOf(email) })
    .first()
    .click();
  await page.getByRole("menuitem", { name: "Settings" }).click();
  // the settings dialog has no heading of its own: a hidden title names it; the revoke dialog, its title
  await expect(modalDialog(page)).toHaveAccessibleName("Settings");
  await modalDialog(page).getByRole("button", { name: "Personal Access Tokens" }).click();
  const revoke = modalDialog(page).getByRole("button", { name: "Revoke token" });
  await revoke.click();
  const dialogs = modalDialog(page);
  await expect(dialogs).toHaveCount(2);
  await expect(deleteButton(dialogs.last())).toBeVisible();
  await expect(dialogs.last()).toHaveAccessibleName("Delete access token");
  // The settings dialog beneath, as the page behind both: inert and hidden.
  expect(
    await dialogs
      .first()
      .evaluate((settings) => settings.closest("[inert]") !== null && settings.closest('[aria-hidden="true"]') !== null)
  ).toBe(true);
  expect(await pageBehindHidden(page)).toBe(true);
  // Escape closes the revoke dialog alone; the settings dialog is back, the button that opened it focused.
  await page.keyboard.press("Escape");
  await expect(dialogs).toHaveCount(1);
  expect(
    await dialogs.evaluate(
      (settings) => settings.closest("[inert]") === null && settings.closest('[aria-hidden="true"]') === null
    )
  ).toBe(true);
  await expect(revoke).toBeFocused();
  expect(await pageBehindHidden(page)).toBe(true);
  // The focus is the keyboard's, so the button's tooltip shows: Escape closes it first, then the settings dialog.
  const tooltip = page.getByText("Revoke token", { exact: true });
  await expect(tooltip).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(tooltip).toHaveCount(0);
  expect(await closedWithin(page)).toBe(false);
  expect(await closedByEscape(page)).toBe(true);
  expect(await pageBehindHidden(page)).toBe(false);
  expect([watch.apiFailures, watch.oldApiRequests, watch.pageErrors]).toEqual([[], [], []]);
  await expectQuietConsole(page, watch);
});

// What a toast covers is out of the pointer's reach for as long as it stays, and one that says a save failed comes just
// as the button is to be pressed again.
test("S6 (page): the toast that says a dialog's save failed covers none of its buttons, at whatever height they are", async ({
  api,
  signedInPage,
}, testInfo) => {
  const user = await namedPerson(api, testInfo, "saver");
  const slug = slugFor(testInfo);
  await createWorkspace(api, user.token, { name: "Acme", slug });
  const project = await createProject(api, user.token, slug, { name: "Web", identifier: "WEB" });
  await turnCycles(api, user.token, project, true);
  await turnModules(api, user.token, project, true);
  const page = await signedInPage(user.tokens);
  const pages = `/${slug}/projects/${project.id}`;
  const dialog = modalDialog(page);
  for (const { path, opener, save } of [
    { path: `${pages}/issues`, opener: "New work item", save: "Save" },
    { path: `${pages}/cycles`, opener: "Add cycle", save: "Create cycle" },
    { path: `${pages}/modules`, opener: "Add Module", save: "Create Module" },
  ]) {
    // oxlint-disable-next-line no-await-in-loop -- one dialog after another
    await test.step(`${save}, of ${opener}`, async () => {
      await page.setViewportSize({ width: 1280, height: 720 });
      await page.goto(path);
      await page.getByRole("button", { name: opener, exact: true }).first().click();
      await dialog.getByPlaceholder("Title", { exact: true }).fill("Unsaved");
      const button = dialog.getByRole("button", { name: save, exact: true });
      await transitionsEnded(dialog);
      // the window ends just under the button, as it does for a longer form in a higher one
      const { y, height } = (await button.boundingBox())!;
      await page.setViewportSize({ width: 1280, height: Math.ceil(y + height) + 24 });
      let refused = 0;
      const refuse = async (route: Route) => {
        if (route.request().method() !== "POST") return route.fallback();
        refused += 1;
        return route.fulfill(problem(503, "Service Unavailable", "server_busy"));
      };
      await page.route(`**${pages.replace(`/${slug}`, "/api/v0")}/**`, refuse);
      await button.click();
      const toasts = page.getByRole("region", { name: "Notifications", exact: true }).getByRole("dialog");
      await expect(toasts.first()).toBeVisible();
      await transitionsEnded(toasts.first());
      // where the button is: the dialog scrolled until it is free, as click() does, would say nothing
      const at = (await button.boundingBox())!;
      await page.mouse.click(at.x + at.width / 2, at.y + at.height / 2);
      await expect.poll(() => refused, { timeout: 2000 }).toBe(2);
      // those gone and the dialog too, the next one comes where the page's toasts do
      await dismissToasts(page);
      await page.unroute(`**${pages.replace(`/${slug}`, "/api/v0")}/**`);
      await page.setViewportSize({ width: 1280, height: 720 });
      await button.click();
      await expect(dialog).toHaveCount(0);
      const made = toasts.first();
      await expect(made).toBeVisible();
      await transitionsEnded(made);
      const box = (await made.boundingBox())!;
      expect([1280 - box.x - box.width, 720 - box.y - box.height].map(Math.round)).toEqual([12, 12]);
    });
  }
});

// The palette has no button at its foot for a toast to cover, and its search is where the toasts come over a dialog.
test("S6 (page): a toast still there as the command palette opens stays at the page's foot, and covers neither its search nor what that finds", async ({
  api,
  signedInPage,
}, testInfo) => {
  const user = await namedPerson(api, testInfo, "typist");
  const slug = slugFor(testInfo);
  await createWorkspace(api, user.token, { name: "Acme", slug });
  const project = await createProject(api, user.token, slug, { name: "Web", identifier: "WEB" });
  await turnCycles(api, user.token, project, true);
  const page = await signedInPage(user.tokens);
  await page.goto(`/${slug}/projects/${project.id}/cycles`);
  const toasts = page.getByRole("region", { name: "Notifications", exact: true }).getByRole("dialog");
  for (const [width, height] of [
    [1280, 720],
    [700, 800],
    [390, 844],
  ] as const) {
    // oxlint-disable-next-line no-await-in-loop -- one window after another
    await test.step(`${width} wide`, async () => {
      await page.setViewportSize({ width, height });
      await page.getByRole("button", { name: /^Add/ }).first().click();
      await modalDialog(page).getByPlaceholder("Title", { exact: true }).fill(`Made at ${width}`);
      await page.keyboard.press("Enter");
      await expect(modalDialog(page)).toHaveCount(0);
      await expect(toasts).toHaveCount(1);
      await openCommands(page);
      await transitionsEnded(modalDialog(page));
      await transitionsEnded(toasts);
      const said = (await toasts.boundingBox())!;
      const panel = modalDialog(page).locator("[cmdk-root]");
      const shown = (await panel.boundingBox())!;
      expect(said.y).toBeGreaterThanOrEqual(shown.y + shown.height);
      expect(Math.round(height - said.y - said.height)).toBe(12);
      await page.keyboard.press("Escape");
      await expect(modalDialog(page)).toHaveCount(0);
      await dismissToasts(page);
    });
  }
});

test("S6 (page): the toasts seen over a dialog stay where they are as it closes, and one that comes under a pointer at rest goes by itself", async ({
  api,
  signedInPage,
}, testInfo) => {
  const user = await namedPerson(api, testInfo, "reader");
  const slug = slugFor(testInfo);
  await createWorkspace(api, user.token, { name: "Acme", slug });
  const project = await createProject(api, user.token, slug, { name: "Web", identifier: "WEB" });
  await turnCycles(api, user.token, project, true);
  const page = await signedInPage(user.tokens);
  await page.goto(`/${slug}/projects/${project.id}/cycles`);
  const dialog = modalDialog(page);
  const toasts = page.getByRole("region", { name: "Notifications", exact: true }).getByRole("dialog");
  const opener = page.getByRole("button", { name: "Add cycle", exact: true }).first();
  /** Asks for a cycle by the keyboard alone. */
  const ask = async (name: string) => {
    await opener.press("Enter");
    await dialog.getByPlaceholder("Title", { exact: true }).fill(name);
    await page.keyboard.press("Enter");
  };

  await test.step("A refusal said over the dialog is where it was once the dialog is closed, for as long as it is there", async () => {
    const cycles = `**/api/v0/projects/${project.id}/cycles`;
    await page.route(cycles, (route) =>
      route.request().method() === "POST"
        ? route.fulfill(problem(503, "Service Unavailable", "server_busy"))
        : route.fallback()
    );
    await ask("Refused");
    await expect(toasts).toHaveCount(1);
    await transitionsEnded(toasts);
    const seen = await toasts.boundingBox();
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
    expect(await toasts.boundingBox()).toEqual(seen);
    await expect(toasts).toHaveCount(0, { timeout: 8_000 });
    await page.unroute(cycles);
  });

  await test.step("The next one comes at the foot, and under the pointer as the window shrinks, which does not hold it", async () => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.mouse.move(1100, 670);
    await ask("Made");
    await expect(dialog).toHaveCount(0);
    await expect(toasts).toHaveCount(1);
    await transitionsEnded(toasts);
    // a focus that comes back starts the toasts' time again, held or not
    await expect(opener).toBeFocused();
    const events = await page
      .getByRole("region", { name: "Notifications", exact: true })
      .evaluateHandle((region: Element) => {
        const heard: string[] = [];
        for (const name of ["mouseover", "mousemove"]) region.addEventListener(name, () => heard.push(name));
        return heard;
      });
    await page.setViewportSize({ width: 1280, height: 720 });
    // the browser says that the pointer enters it, though it has not moved
    await expect.poll(() => events.jsonValue()).toContain("mouseover");
    expect(await events.jsonValue()).not.toContain("mousemove");
    await expect(toasts).toHaveCount(0, { timeout: 8_000 });
  });
});
