import type { Locator, Page } from "@playwright/test";

import { createProject, createWorkspace, slugFor } from "../../fixtures/api";
import { emailFor } from "../../fixtures/auth";
import { tabKey, tabStops } from "../../fixtures/keys";
import { createIssue } from "../../fixtures/issues";
import { issueRow } from "../../fixtures/locators/issue-list";
import { closePeekButton, peekView } from "../../fixtures/locators/issue-peek";
import { mainSidebar } from "../../fixtures/locators/workspace-menu";
import { modalDialog } from "../../fixtures/dialogs";
import { expectItemsStacked, expectPopupBesideButton } from "../../fixtures/menus";
import { cyclesPath } from "../../fixtures/cycle-pages";
import { createModule } from "../../fixtures/modules";
import { modulePath, turnModules } from "../../fixtures/module-pages";
import { namedPerson, registerOnboarded } from "../../fixtures/people";
import { cycleListWorld } from "../../fixtures/planning-list-pages";
import { LONG_NAME } from "../../fixtures/page-header";
import { dayFromToday } from "../../fixtures/days";
import { expect, test } from "../../fixtures/test";

// S8 on a narrow window, where what stands beside the page on a wide one lies over it: the workspace's sidebar, the
// progress of a cycle's or a module's page, and the preview of one on its list. The page it covers is then no one's to
// reach; what covers it takes the focus as it opens, and gives it back as it closes.

const NARROW = { width: 700, height: 800 };
const WIDE = { width: 1280, height: 800 };

/** Opens the calendar of the days in panel, by the keyboard and by the pointer, and closes it alone by Escape. */
async function closesItsCalendarAlone(page: Page, panel: Locator) {
  const days = panel.getByRole("button", { name: /^Date range/ });
  const calendar = page.getByRole("dialog", { name: "Date range", exact: true });
  for (const open of [
    async () => {
      await days.focus();
      await page.keyboard.press("Enter");
    },
    () => days.click(),
    // Safari gives a button that is pressed no focus
    async () => {
      await days.click();
      await days.evaluate((button: HTMLElement) => button.blur());
    },
  ]) {
    await open();
    await expect(calendar).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(calendar).toHaveCount(0);
    await expect(panel).toBeVisible();
  }
  await panel.focus();
}

const outOfReach = (part: Locator) => part.evaluate((element) => element.closest("[inert]") !== null);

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

  await test.step("The top bar stays in reach over it, of the pointer and of Tab", async () => {
    const menu = page.getByRole("button", { name: "Open workspace switcher", exact: true });
    await menu.click();
    await expect(page.getByRole("menu")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("menu")).toHaveCount(0);
    await expect(inside).toBeVisible();
    await inside.focus();
    const stops = await tabStops(page, page.locator("body"), tabKey(browserName), 60);
    expect(stops.join()).toContain("Open workspace switcher");
  });

  await test.step("Closed by Escape, it gives the focus back to the header's toggle", async () => {
    await inside.focus();
    // Escape closes first the tooltip of the last control that Tab was on
    await expect(page.getByRole("tooltip")).toHaveCount(0);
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
      expect(await outOfReach(row)).toBe(true);
      await page.keyboard.press(tabKey(browserName));
      await expect(panel.getByRole("button", { name: "Close", exact: true })).toBeFocused();
      await closesItsCalendarAlone(page, panel);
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

  await test.step("The window widening under a list of the progress, or the panel closing: the work items are within reach", async () => {
    const row = page.getByRole("link", { name: /Plan/ }).first();
    const details = page.getByRole("button", { name: "Toggle details", exact: true });
    const panel = page.getByRole("region", { name: "Alpha", exact: true });
    await details.click();
    await panel.locator('button[aria-haspopup="listbox"]').first().click();
    await expect(page.getByRole("listbox")).toBeVisible();
    await page.setViewportSize(WIDE);
    // by its label alone: under the open list it has no role
    await expect(page.locator('[aria-label="Close details"]')).toHaveCount(0);
    await page.keyboard.press("Escape");
    await expect(page.getByRole("listbox")).toHaveCount(0);
    await row.click({ trial: true });
    await page.setViewportSize(NARROW);
    await expect(panel).toHaveCount(0);
  });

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
    await closesItsCalendarAlone(page, panel);
    await page.keyboard.press("Escape");
    await expect(panel).toHaveCount(0);
    expect(await covered()).toBe(false);
    await expect(more).toBeFocused();
  });
});

test("S8 (page): on a narrow window a person's card takes the focus from the page it covers, and on a wide one it is beside it", async ({
  api,
  browserName,
  signedInPage,
}, testInfo) => {
  const user = await namedPerson(api, testInfo, "wide");
  const slug = slugFor(testInfo, "w");
  await createWorkspace(api, user.token, { name: "Acme", slug });
  const project = await createProject(api, user.token, slug, { name: "Web", identifier: "WEB" });
  const plan = await createIssue(api, user.token, project.id, { name: "Plan", assignee_ids: [user.id] });
  const page = await signedInPage(user.tokens);
  await page.setViewportSize(NARROW);
  await page.goto(`/${slug}/profile/${user.id}/assigned`);
  const row = issueRow(page, plan.id);
  await expect(row).toBeVisible();
  const card = page.getByRole("region", { name: "Wide", exact: true });
  const details = page.getByRole("button", { name: "Toggle details", exact: true });
  const edit = page.getByRole("button", { name: "Edit", exact: true });
  await expect(details).toHaveAttribute("aria-expanded", "false");
  // closed, it is not there: none of its controls is Tab's to reach
  await expect(edit).toHaveCount(0);

  await details.focus();
  await page.keyboard.press("Enter");
  await expect(details).toHaveAttribute("aria-expanded", "true");
  await expect(card).toBeFocused();
  expect(await outOfReach(row)).toBe(true);
  await page.keyboard.press(tabKey(browserName));
  await expect(edit).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(card).toHaveCount(0);
  await expect(details).toBeFocused();
  // a press beside it closes it, and is none on the page under it
  await details.click();
  await expect(card).toBeVisible();
  await page.getByRole("button", { name: "Close details", exact: true }).click({ position: { x: 20, y: 200 } });
  await expect(card).toHaveCount(0);
  await row.click({ trial: true });

  await details.click();
  await expect(card).toBeVisible();
  await page.setViewportSize(WIDE);
  await expect(card).toHaveCount(0);
  await expect(edit).toBeVisible();
  await row.click({ trial: true });
  await page.setViewportSize(NARROW);
  await expect(edit).toHaveCount(0);
  await expect(details).toHaveAttribute("aria-expanded", "false");

  // the header stays in reach over it, and the card goes with the page it lay over
  await details.click();
  await expect(card).toBeVisible();
  await page.getByRole("button", { name: "Assigned", exact: true }).click();
  await page.getByRole("menuitem", { name: "Created", exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`/${slug}/profile/${user.id}/created$`));
  await expect(card).toHaveCount(0);
  await row.click({ trial: true });
});

// Whatever is open in what covers the page, or over it, as that goes: once both are gone, the page is within reach again,
// and the sidebar by whether it shows.
const WAYS: {
  way: string;
  /** Whether the window is wide by the end, the sidebar then beside the page. */
  widens?: boolean;
  go: (page: Page, sidebar: Locator, slug: string) => Promise<void>;
}[] = [
  {
    way: "the window widens under a menu of the sidebar's",
    widens: true,
    go: async (page, sidebar) => {
      await openSidebar(page);
      await openMenuOf(sidebar);
      await widen(page);
      await page.keyboard.press("Escape");
    },
  },
  {
    way: "the browser goes back under a menu of the sidebar's",
    go: async (page, sidebar) => {
      const { pathname } = new URL(page.url());
      await openSidebar(page);
      await sidebar.getByRole("link", { name: "Drafts", exact: true }).click();
      // the address is the drafts' before their page is there: a key pressed until then goes to the page that leaves
      await expect(page.getByRole("button", { name: "Draft a work item", exact: true })).toBeVisible();
      await openSidebar(page);
      await openMenuOf(sidebar);
      await page.goBack();
      await expect(page).toHaveURL((url) => url.pathname === pathname);
    },
  },
  {
    way: "a menu of the sidebar's goes to another page",
    go: async (page, sidebar) => {
      await openSidebar(page);
      await openMenuOf(sidebar);
      await page.getByRole("menuitem", { name: "Settings", exact: true }).click();
      await expect(page).toHaveURL(/\/settings\//);
      await page.goBack();
    },
  },
  {
    way: "Escape closes a menu of the sidebar's, and then the sidebar",
    go: async (page, sidebar) => {
      await openSidebar(page);
      await openMenuOf(sidebar);
      await page.keyboard.press("Escape");
      await expect(page.getByRole("menu")).toHaveCount(0);
      await page.keyboard.press("Escape");
    },
  },
  {
    way: "the window widens under a dialog opened from the sidebar",
    widens: true,
    go: async (page, sidebar) => {
      await openSidebar(page);
      await sidebar.getByRole("button", { name: "New work item", exact: true }).click();
      await expect(modalDialog(page).getByRole("button", { name: "Discard", exact: true })).toBeVisible();
      await widen(page);
      await modalDialog(page).getByRole("button", { name: "Discard", exact: true }).click();
      await expect(modalDialog(page)).toHaveCount(0);
    },
  },
  {
    way: "the window widens under the search of the top bar, open over the sidebar",
    widens: true,
    go: async (page) => {
      await openSidebar(page);
      await page.getByPlaceholder("Search commands...", { exact: true }).click();
      await expect(page.getByRole("option").first()).toBeVisible();
      await widen(page);
      await page.keyboard.press("Escape");
      await page.keyboard.press("Escape");
    },
  },
  {
    way: "the window narrows under a menu of the page's, the sidebar going",
    go: async (page) => {
      await widen(page);
      await page.getByRole("button", { name: "Display", exact: true }).click();
      await page.setViewportSize(NARROW);
      await page.keyboard.press("Escape");
    },
  },
  {
    way: "the window narrows and widens under a menu of the page's",
    widens: true,
    go: async (page) => {
      await widen(page);
      await page
        .getByRole("main")
        .last()
        .getByRole("button", { name: /^Priority/ })
        .first()
        .click();
      await expect(page.getByRole("listbox")).toBeVisible();
      await page.setViewportSize(NARROW);
      await widen(page);
      await page.keyboard.press("Escape");
    },
  },
  {
    way: "the window widens under a list of a work item's peek",
    widens: true,
    go: async (page) => {
      await page.getByRole("link", { name: /Plan/ }).first().click();
      const peek = peekView(page);
      await peek
        .getByRole("button", { name: /^Priority/ })
        .last()
        .click();
      await expect(page.getByRole("listbox")).toBeVisible();
      await widen(page);
      await page.keyboard.press("Escape");
      await expect(page.getByRole("listbox")).toHaveCount(0);
      await expect(closePeekButton(peek)).toBeVisible();
      await closePeekButton(peek).click();
    },
  },
];

async function openSidebar(page: Page) {
  const toggle = page.getByRole("main").last().getByRole("button", { name: "Toggle sidebar", exact: true });
  await toggle.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("button", { name: "Close sidebar", exact: true })).toBeVisible();
}
/** Makes the window wide, and waits for the page to take it: the sidebar has no scrim any more, under a menu either. */
async function widen(page: Page) {
  await page.setViewportSize(WIDE);
  await expect(page.locator("[data-sidebar-scrim]")).toHaveCount(0);
}
async function openMenuOf(sidebar: Locator) {
  await sidebar.getByRole("link", { name: "Web", exact: true }).hover();
  await sidebar.getByRole("button", { name: "Web quick actions", exact: true }).click();
  await expect(sidebar.page().getByRole("menuitem").first()).toBeVisible();
}

for (const { way, widens = false, go } of WAYS)
  test(`S8 (page): the page is within reach again once ${way}`, async ({ api, signedInPage }, testInfo) => {
    const tokens = await registerOnboarded(api, emailFor(testInfo));
    const slug = slugFor(testInfo);
    await createWorkspace(api, tokens.access_token, { name: "Acme", slug });
    const web = await createProject(api, tokens.access_token, slug, { name: "Web", identifier: "WEB" });
    await createIssue(api, tokens.access_token, web.id, { name: "Plan" });
    const page = await signedInPage(tokens);
    await page.setViewportSize(NARROW);
    await page.goto(`/${slug}/projects/${web.id}/issues`);
    const row = page.getByRole("link", { name: /Plan/ }).first();
    await expect(row).toBeVisible();

    const sidebar = mainSidebar(page);
    await go(page, sidebar, slug);
    await expect(page.getByRole("menu").or(page.getByRole("listbox")).or(modalDialog(page))).toHaveCount(0);

    await expect.poll(() => outOfReach(row)).toBe(false);
    await row.click();
    const peek = peekView(page);
    await expect.poll(() => outOfReach(closePeekButton(peek))).toBe(false);
    await closePeekButton(peek).click();
    await expect.poll(() => outOfReach(sidebar.getByRole("link", { name: "Web", exact: true }))).toBe(!widens);
  });

// The top bar's menu and one of the sidebar's, whose words are longer than one another: on every window each says all
// that it offers, one under another, none past the menu's side.
test("S8 (page): a menu's items stand one under another within it, on a wide window and on a phone's", async ({
  api,
  signedInPage,
}, testInfo) => {
  const tokens = await registerOnboarded(api, emailFor(testInfo));
  const slug = slugFor(testInfo);
  await createWorkspace(api, tokens.access_token, { name: "Acme", slug });
  await createProject(api, tokens.access_token, slug, { name: "Web", identifier: "WEB" });
  const page = await signedInPage(tokens);
  await page.setViewportSize(WIDE);
  await page.goto(`/${slug}/projects`);
  const sidebar = mainSidebar(page);
  const menusStack = async () => {
    await openMenuOf(sidebar);
    await expectItemsStacked(page);
    await page.keyboard.press("Escape");
    await page.getByRole("button", { name: "Help", exact: true }).click();
    await expectItemsStacked(page);
    await page.keyboard.press("Escape");
  };
  await menusStack();
  await page.setViewportSize({ width: 390, height: 800 });
  await openSidebar(page);
  await menusStack();
});

test("S8 (page): a menu of the sidebar's opens at its button, on a wide window and on a phone's, and as the sidebar still comes in", async ({
  api,
  signedInPage,
}, testInfo) => {
  const tokens = await registerOnboarded(api, emailFor(testInfo));
  const slug = slugFor(testInfo);
  await createWorkspace(api, tokens.access_token, { name: "Acme", slug });
  await createProject(api, tokens.access_token, slug, { name: "Web", identifier: "WEB" });
  const page = await signedInPage(tokens);
  await page.setViewportSize(WIDE);
  await page.goto(`/${slug}/projects`);
  const sidebar = mainSidebar(page);
  const button = sidebar.getByRole("button", { name: "Web quick actions", exact: true });
  await openMenuOf(sidebar);
  await expectPopupBesideButton(page.getByRole("menu"), button);
  await page.keyboard.press("Escape");
  await page.setViewportSize({ width: 390, height: 800 });
  await openSidebar(page);
  await openMenuOf(sidebar);
  await expectPopupBesideButton(page.getByRole("menu"), button);
  await page.keyboard.press("Escape");
  await sidebar.getByRole("button", { name: "Toggle sidebar", exact: true }).click();
  await openSidebar(page);
  await button.focus();
  await page.keyboard.press("Enter");
  await expect(() => expectPopupBesideButton(page.getByRole("menu"), button)).toPass();
});

test("S8 (page): the top bar of a narrow window, a phone's too, has every control of its own in the window and in reach, and so are its menus and its search", async ({
  api,
  signedInPage,
}, testInfo) => {
  const tokens = await registerOnboarded(api, emailFor(testInfo));
  const slug = slugFor(testInfo);
  await createWorkspace(api, tokens.access_token, { name: LONG_NAME, slug });
  const page = await signedInPage(tokens);
  await page.goto(`/${slug}/projects`);
  const search = page.getByPlaceholder("Search commands...", { exact: true });
  const bar = search.locator("xpath=ancestor::div[.//*[@aria-label='Open workspace switcher']][1]");
  const controls = bar.locator("a[href], button, input");
  /** Expects each control whole in the window, one beside another, and the pointer to reach it. */
  const inReach = async () => {
    await expect(controls).toHaveCount(5);
    let before = 0;
    for (const control of await controls.all()) {
      await expect(control).toBeInViewport({ ratio: 1 });
      await control.click({ trial: true });
      const box = (await control.boundingBox())!;
      expect(box.x, "beside the one before it").toBeGreaterThanOrEqual(before);
      before = box.x + box.width;
    }
  };
  await expect(bar).toContainText(LONG_NAME);
  for (const width of [320, 360, 390, 430, 481, 600, 767]) {
    await test.step(`${width} wide`, async () => {
      await page.setViewportSize({ width, height: 800 });
      await inReach();
      for (const menu of await bar.locator("button").all()) {
        await menu.click();
        await expect(page.getByRole("menu")).toBeInViewport({ ratio: 1 });
        await page.keyboard.press("Escape");
        await expect(page.getByRole("menu")).toHaveCount(0);
      }
      await search.click();
      const found = page.getByRole("option");
      await expect(found.first()).toBeInViewport({ ratio: 1 });
      await search.pressSequentially("members");
      await expect(found).toHaveCount(1);
      await expect(found).toBeInViewport({ ratio: 1 });
      await expect(search).toBeInViewport({ ratio: 1 });
      expect((await search.boundingBox())!.width, "room for what is typed").toBeGreaterThan(200);
      await expect(page.getByRole("button", { name: "Clear search", exact: true })).toBeInViewport({ ratio: 1 });
      await page.keyboard.press("Escape");
      await page.keyboard.press("Escape");
      await expect(found).toHaveCount(0);
      await inReach();
    });
  }
});
