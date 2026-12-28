import { createProject, createWorkspace, slugFor } from "../../fixtures/api";
import { emailFor } from "../../fixtures/auth";
import { tabKey, tabStops } from "../../fixtures/keys";
import { mainSidebar } from "../../fixtures/locators/workspace-menu";
import { cyclesPath } from "../../fixtures/cycle-pages";
import { createModule } from "../../fixtures/modules";
import { modulePath, turnModules } from "../../fixtures/module-pages";
import { registerOnboarded } from "../../fixtures/people";
import { cycleListWorld } from "../../fixtures/planning-list-pages";
import { dayFromToday } from "../../fixtures/days";
import { expect, test } from "../../fixtures/test";

// S8 on a narrow window, where what stands beside the page on a wide one lies over it: the workspace's sidebar, the
// progress of a cycle's or a module's page, and the preview of one on its list. The page it covers is then no one's to
// reach; what covers it takes the focus as it opens, and gives it back as it closes.

const NARROW = { width: 700, height: 800 };

test("S8 (page): on a narrow window the sidebar over the page takes the focus, and the page under it has none until it closes", async ({
  api,
  browserName,
  signedInPage,
}, testInfo) => {
  const tokens = await registerOnboarded(api, emailFor(testInfo));
  const slug = slugFor(testInfo);
  await createWorkspace(api, tokens.access_token, { name: "Acme", slug });
  await createProject(api, tokens.access_token, slug, { name: "Web", identifier: "WEB" });
  const page = await signedInPage(tokens);
  await page.goto(`/${slug}/projects`);
  const sidebar = mainSidebar(page);
  await expect(sidebar.getByRole("link", { name: "Web", exact: true })).toBeVisible();

  await test.step("A menu of the sidebar's, open as the window gets narrow and the sidebar closes, closes with it", async () => {
    await sidebar.getByRole("link", { name: "Web", exact: true }).hover();
    await sidebar.getByRole("button", { name: "Web quick actions", exact: true }).click();
    await expect(page.getByRole("menu")).toBeVisible();
    await page.setViewportSize(NARROW);
    await expect(page.getByRole("menu")).toHaveCount(0);
  });

  const main = page.getByRole("main").last();
  const toggle = main.getByRole("button", { name: "Toggle sidebar", exact: true });
  const inside = sidebar.getByRole("button", { name: "Toggle sidebar", exact: true });
  await test.step("Opened by the header's toggle, it has the focus, and Tab goes to none of the page's controls", async () => {
    await toggle.focus();
    await page.keyboard.press("Enter");
    await expect(inside).toBeFocused();
    const stops = await tabStops(page, main, tabKey(browserName), 30);
    expect(stops.filter((stop) => !stop.startsWith("outside: "))).toEqual([]);
  });

  await test.step("Closed by Escape, it gives the focus back to the header's toggle", async () => {
    await inside.focus();
    await page.keyboard.press("Escape");
    await expect(toggle).toBeFocused();
  });

  await test.step("Opened by its shortcut from a control of the page, it takes the focus from it", async () => {
    await main.getByRole("link", { name: "Web" }).first().focus();
    await page.keyboard.press("Control+b");
    await expect(inside).toBeFocused();
    await page.keyboard.press("Control+b");
    await expect(toggle).toBeFocused();
  });
});

test("S8 (page): on a narrow window a cycle's and a module's progress, and the preview of one on its list, take the focus from the page they cover", async ({
  api,
  browserName,
  signedInPage,
}, testInfo) => {
  const w = await cycleListWorld(api, testInfo);
  await turnModules(api, w.token, w.web, true);
  const sprint = await w.cycle("Sprint", { start_date: dayFromToday(-7), end_date: dayFromToday(7) });
  const alpha = await createModule(api, w.token, w.web.id, { name: "Alpha" });
  await w.item("Plan", { cycle_id: sprint.id, module_ids: [alpha.id] });
  const page = await signedInPage(w.mem.tokens);
  await page.setViewportSize(NARROW);

  for (const { name, path } of [
    { name: "Sprint", path: w.path(sprint.id) },
    { name: "Alpha", path: modulePath(w.slug, w.web.id, alpha.id) },
  ]) {
    // oxlint-disable-next-line no-await-in-loop -- one page after another
    await test.step(`${name}'s page: its progress is closed until opened, by the header's toggle`, async () => {
      await page.goto(path);
      const row = page.getByRole("link", { name: /Plan/ }).first();
      await expect(row).toBeVisible();
      const details = page.getByRole("button", { name: "Toggle details", exact: true });
      await expect(details).toHaveAttribute("aria-pressed", "false");
      await details.focus();
      await page.keyboard.press("Enter");
      const panel = page.getByRole("region", { name, exact: true });
      await expect(panel).toBeFocused();
      expect(await row.evaluate((element) => element.closest("[inert]") !== null)).toBe(true);
      await page.keyboard.press(tabKey(browserName));
      await expect(panel.getByRole("button", { name: "Close", exact: true })).toBeFocused();
      await page.keyboard.press("Escape");
      await expect(panel).toHaveCount(0);
      await expect(details).toBeFocused();
      // A press beside it closes it too, and is none on the page under it.
      await details.click();
      await page.getByRole("button", { name: "Close details", exact: true }).click({ position: { x: 20, y: 200 } });
      await expect(panel).toHaveCount(0);
      expect(new URL(page.url()).pathname).toBe(path);
    });
  }

  await test.step("Sprint previewed on the list of cycles: over the list, which is out of reach until it closes", async () => {
    await page.goto(cyclesPath(w.slug, w.web.id));
    const link = page.locator(`a[href="${w.path(sprint.id)}"]`).last();
    await expect(link).toBeVisible();
    const covered = () => link.evaluate((element) => element.closest("[inert]") !== null);
    const more = page.getByRole("button", { name: "More details", exact: true }).last();
    await more.focus();
    await page.keyboard.press("Enter");
    const panel = page.getByRole("region", { name: "Sprint", exact: true });
    await expect(panel).toBeFocused();
    expect(await covered()).toBe(true);
    await page.keyboard.press("Escape");
    await expect(panel).toHaveCount(0);
    expect(await covered()).toBe(false);
    await expect(more).toBeFocused();
  });
});
