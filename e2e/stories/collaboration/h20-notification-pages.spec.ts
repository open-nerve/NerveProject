import type { Locator, Page, TestInfo } from "@playwright/test";

import type { Api } from "../../fixtures/api";
import type { AuthTokens } from "../../fixtures/auth";
import { expectOutlinesWhole, expectQuietConsole, watchPage } from "../../fixtures/browser";
import { createIssueComment } from "../../fixtures/comments";
import { zonedDay } from "../../fixtures/days";
import { deferred } from "../../fixtures/deferred";
import {
  closedByBackdropClick,
  closedByEscape,
  enabledWithin,
  focusInDialog,
  modalDialog,
  pageBehindHidden,
} from "../../fixtures/dialogs";
import { createIssue, updateIssue } from "../../fixtures/issues";
import { tabKey, tabStops } from "../../fixtures/keys";
import { cancelButton } from "../../fixtures/locators/controls";
import { closePeekButton } from "../../fixtures/locators/issue-peek";
import { displayButton } from "../../fixtures/locators/list-controls";
import { chooseByKeyboard, expectListBesideButton } from "../../fixtures/menus";
import {
  cardItems,
  cardSaying,
  expectActionsShown,
  listRead,
  notificationWorld,
  notificationsPath,
  unreadReach,
} from "../../fixtures/notification-pages";
import { notificationsSent } from "../../fixtures/notifications";
import { recordApi, sentHeld } from "../../fixtures/requests";
import { expect, test } from "../../fixtures/test";
import { toast } from "../../fixtures/toasts";

// H20's page version for the notifications page's keys and names (M7 design 2, H20; P4 spec 2.6, 2.7, 2.11, R16,
// re-93 I3), in each browser: the tabs say their unread and which is chosen, the arrow keys moving among them; a card
// is a main button, Enter opening it, and its actions beside it, each reached by Tab, named by its row and shown as the
// card holds the focus; the type filter and the view menu are popovers of plain buttons, Tab moving among them, Enter
// and Space toggling each once, each saying whether it is pressed, Escape closing the menu and giving the focus back to
// its button; the snooze menu moves by the arrow keys, Enter choosing, Escape closing it onto its button. The custom
// snooze dialog is named, holds the focus, the page behind it inert; its missing fields say so under them, described
// by it, the first taking the focus; its time is a select of the keyboard, its list beside it, named by its field and
// the half hour picked; Escape and Cancel close it, the focus back on the row's snooze button, but not while nerve
// snoozes. A card that leaves the list by its own action gives the focus to the next card, else the previous, else the
// list; one that stays has it back on the action once nerve has answered, a refused preset snooze's on the menu's
// button, chosen by the keyboard or the pointer. Each control's focus outline shows whole. Every request is /api/v0's;
// none fails but the two a proxy refuses. Late answers are h20-notification-late-pages.spec.ts's.

test.use({ timezoneId: "America/Los_Angeles" });

/** The main button of card: what it shows, which opens it. */
function mainOf(card: Locator): Locator {
  return card.getByRole("button").first();
}

/** Presses key on page, then checks that target has the focus. */
async function pressTo(page: Page, key: string, target: Locator): Promise<void> {
  await page.keyboard.press(key);
  await expect(target).toBeFocused();
}

/**
 * bob's notifications page, signed in: in its all tab four cards of Fix, alice's work item, which ref names: its creation,
 * its assignment to him, her comment and its priority, read on it by what they say; two mentions of him, in Fix's
 * description and in a comment, in its mentions tab.
 */
async function bobsNotifications(api: Api, testInfo: TestInfo, signedInPage: (tokens: AuthTokens) => Promise<Page>) {
  const { alice, bob, slug, web } = await notificationWorld(api, testInfo);
  const fix = await createIssue(api, alice.token, web.id, { name: "Fix", assignee_ids: [bob.id] });
  await notificationsSent(api, bob.token, slug, 2);
  await createIssueComment(api, alice.token, fix.id, "<p>Looks good</p>");
  await notificationsSent(api, bob.token, slug, 3);
  await updateIssue(api, alice.token, fix.id, { priority: "high" });
  const mention = `<mention-component entity_name="user_mention" entity_identifier="${bob.id}"></mention-component>`;
  await updateIssue(api, alice.token, fix.id, { description_html: `<p>See ${mention}</p>` });
  await createIssueComment(api, alice.token, fix.id, `<p>Hi</p>${mention}`);
  await unreadReach(api, bob.token, slug, { all: 4, mentions: 2 });
  const page = await signedInPage(bob.tokens);
  const watch = await watchPage(page);
  await page.goto(notificationsPath(slug));
  const cards = cardItems(page);
  await expect(cards).toHaveCount(4);
  return {
    bob,
    slug,
    ref: `WEB-${fix.sequence_id} Fix`,
    page,
    watch,
    cards,
    priority: cardSaying(page, "Alice set the priority to High"),
    commented: cardSaying(page, "Alice commented"),
    assigned: cardSaying(page, "Alice assigned Bob"),
    created: cardSaying(page, "Alice created the work item"),
  };
}

test("H20 (page): bob works the notifications page's tabs, cards, type filter and view menu by the keyboard", async ({
  api,
  browserName,
  signedInPage,
}, testInfo) => {
  const { slug, ref, page, watch, cards, priority } = await bobsNotifications(api, testInfo, signedInPage);
  const key = tabKey(browserName);
  const { all, mentions } =
    await test.step("The inbox's link and the tabs say the unread; the chosen tab says it is", async () => {
      // The arrow keys move the choice.
      await expect(page.getByRole("link", { name: "Inbox, 6 unread", exact: true })).toBeVisible();
      const [all, mentions] = [
        page.getByRole("tab", { name: "All, 4 unread", exact: true }),
        page.getByRole("tab", { name: "Mentions, 2 unread", exact: true }),
      ];
      await expect(all).toHaveAttribute("aria-selected", "true");
      await expect(mentions).toHaveAttribute("aria-selected", "false");
      await all.focus();
      await pressTo(page, "ArrowRight", mentions);
      await expect(mentions).toHaveAttribute("aria-selected", "true");
      await expect(cards).toHaveCount(2);
      await pressTo(page, "ArrowLeft", all);
      await expect(all).toHaveAttribute("aria-selected", "true");
      await expect(cards).toHaveCount(4);
      return { all, mentions };
    });

  await test.step("A card: its main button, then its actions, each named by its row, shown as the card holds the focus", async () => {
    // Then the next card's main button.
    await mainOf(priority).focus();
    await expectActionsShown(priority, `Mark ${ref} read`, true);
    expect(await tabStops(page, page.getByRole("tabpanel"), key, 4)).toEqual([
      `Mark ${ref} read`,
      `Archive ${ref}`,
      `Snooze ${ref}`,
      expect.stringContaining("Alice commented"),
    ]);
    await expectOutlinesWhole(
      page,
      key,
      all,
      mainOf(priority),
      ...[`Mark ${ref} read`, `Archive ${ref}`, `Snooze ${ref}`].map((name) =>
        priority.getByRole("button", { name, exact: true })
      ),
      ...["Mark all as read", "Refresh", "Inbox Filters", "Display"].map((name) =>
        page.getByRole("button", { name, exact: true })
      )
    );
  });

  const button = (name: string) => page.getByRole("button", { name, exact: true });
  await test.step("The type filter: Enter opens it; Tab moves among its buttons, each saying whether it is pressed", async () => {
    // Enter presses one, once, the list read by it (none created by him); Space lets it go, once; Escape closes
    // it, back on its button.
    const filters = page.getByRole("button", { name: "Inbox Filters", exact: true });
    const [mine, made, followed] = [button("Assigned to me"), button("Created by me"), button("Subscribed by me")];
    await filters.focus();
    await page.keyboard.press("Enter");
    await pressTo(page, key, mine);
    await pressTo(page, key, made);
    await pressTo(page, key, followed);
    await pressTo(page, `Shift+${key}`, made);
    await expect(made).toHaveAttribute("aria-pressed", "false");
    const typed = recordApi(page);
    await page.keyboard.press("Enter");
    await expect(made).toHaveAttribute("aria-pressed", "true");
    await expect(
      page.getByText("Updates for your subscribed work items will appear here", { exact: true })
    ).toBeVisible();
    await expect.poll(typed).toEqual({
      pending: 0,
      requests: [listRead(slug, "tab=all&type=created&archived=false&snoozed=false&limit=100")],
    });
    await expect(made).toBeFocused();
    await page.keyboard.press(" ");
    await expect(made).toHaveAttribute("aria-pressed", "false");
    await expect(cards).toHaveCount(4);
    await page.keyboard.press("Escape");
    await expect(made).toHaveCount(0);
    await expect(filters).toBeFocused();
  });

  await test.step("The view menu: Space opens it", async () => {
    // The archived pressed by Space, then the snoozed by Enter, which lets the archived go; Escape closes it, back
    // on its button; the snoozed let go by the pointer.
    const display = displayButton(page);
    const [unreadView, archivedView, snoozedView] = [
      button("Show unread"),
      button("Show archived"),
      button("Show snoozed"),
    ];
    await display.focus();
    await page.keyboard.press(" ");
    await pressTo(page, key, unreadView);
    await pressTo(page, key, archivedView);
    await page.keyboard.press(" ");
    await expect(archivedView).toHaveAttribute("aria-pressed", "true");
    await pressTo(page, key, snoozedView);
    await page.keyboard.press("Enter");
    await expect(snoozedView).toHaveAttribute("aria-pressed", "true");
    await expect(archivedView).toHaveAttribute("aria-pressed", "false");
    await expect(unreadView).toHaveAttribute("aria-pressed", "false");
    await page.keyboard.press("Escape");
    await expect(snoozedView).toHaveCount(0);
    await expect(display).toBeFocused();
    await display.click();
    await snoozedView.click();
    await page.keyboard.press("Escape");
    await expect(cards).toHaveCount(4);
  });

  await test.step("The mentions tab: Enter on a card's main button opens its work item beside the list", async () => {
    await mentions.click();
    const first = cards.first();
    await mainOf(first).focus();
    await page.keyboard.press("Enter");
    await expect(closePeekButton(page)).toBeVisible();
  });
  expect([watch.apiFailures, watch.oldApiRequests, watch.pageErrors]).toEqual([[], [], []]);
  await expectQuietConsole(page, watch);
});

test("H20 (page): bob snoozes a notification by the keyboard, in the menu and in its dialog", async ({
  api,
  signedInPage,
}, testInfo) => {
  const { bob, slug, ref, page, watch, priority, commented } = await bobsNotifications(api, testInfo, signedInPage);
  const snooze = priority.getByRole("button", { name: `Snooze ${ref}`, exact: true });
  await test.step("The snooze menu: Enter opens it, its presets and Custom its items; Escape closes it, back on its button", async () => {
    // Custom chosen by the arrow keys and Enter opens the dialog.
    await snooze.focus();
    await page.keyboard.press("Enter");
    const menu = page.getByRole("menu");
    await expect(menu.getByRole("menuitem")).toHaveText(["1 day", "3 days", "5 days", "1 week", "2 weeks", "Custom"]);
    await page.keyboard.press("Escape");
    await expect(menu).toHaveCount(0);
    await expect(snooze).toBeFocused();
    await chooseByKeyboard(page, snooze, "Custom");
  });

  const dialog = modalDialog(page);
  const date = dialog.getByRole("button", { name: "Pick a date", exact: true });
  await test.step("The dialog: named, the focus within it, the page behind it inert", async () => {
    // Sent with nothing picked, it says so under each field, which it describes, the date taking the focus; Escape
    // closes it, back on the row's snooze button.
    await expect(dialog).toHaveAccessibleName("Customize snooze time");
    expect(await focusInDialog(page)).toBe(true);
    expect(await pageBehindHidden(page)).toBe(true);
    await dialog.getByRole("button", { name: "Snooze", exact: true }).click();
    await Promise.all(
      [date, dialog.getByRole("button", { name: "Pick a time", exact: true })].map(async (field) => {
        await expect(field).toHaveAttribute("aria-invalid", "true");
        await expect(field).toHaveAccessibleDescription("This field is required");
      })
    );
    await expect(date).toBeFocused();
    expect(await closedByEscape(page)).toBe(true);
    await expect(snooze).toBeFocused();
  });
  await test.step("Again, closed by Cancel: back on the snooze button", async () => {
    await chooseByKeyboard(page, snooze, "Custom");
    await cancelButton(dialog).click();
    await expect(dialog).toHaveCount(0);
    await expect(snooze).toBeFocused();
  });

  await test.step("Again: tomorrow, by the calendar", async () => {
    // The time by the keyboard, its list beside its button, 12:30 AM the second half hour, the select named by its
    // field and it. Sent, nerve's answer held: no Escape, no click outside, no Cancel closes it, the focus within
    // it. Let through: closed, said, the card gone, the focus on the next card's main button.
    await chooseByKeyboard(page, snooze, "Custom");
    const tomorrow = zonedDay(1, "America/Los_Angeles");
    await date.click();
    const calendar = page.getByRole("dialog", { name: "Pick a date", exact: true });
    const [year = "", month = ""] = tomorrow.split("-");
    await calendar.getByRole("combobox", { name: "Choose the Year" }).selectOption(year);
    await calendar.getByRole("combobox", { name: "Choose the Month" }).selectOption(String(Number(month) - 1));
    await calendar.locator(`[data-day="${tomorrow}"] button`).first().click();
    const time = dialog.getByRole("button", { name: "Pick a time", exact: true });
    await time.focus();
    await page.keyboard.press("Enter");
    await expectListBesideButton(page, time);
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("Enter");
    const picked = dialog.getByRole("button", { name: "Time, 12:30 AM", exact: true });
    await expect(picked).toBeFocused();
    await expect(page.getByRole("listbox")).toHaveCount(0);
    const note = (await notificationsSent(api, bob.token, slug, 4)).find((n) => n.data.change.field === "priority");
    const held = await sentHeld(page, "PATCH", `/api/v0/notifications/${note?.id}`, () =>
      dialog.getByRole("button", { name: "Snooze", exact: true }).click()
    );
    let released = false;
    try {
      expect(await closedByEscape(page)).toBe(false);
      expect(await closedByBackdropClick(page)).toBe(false);
      expect(await enabledWithin(cancelButton(dialog))).toBe(false);
      expect(await focusInDialog(page)).toBe(true);
      expect((await held.release()).status()).toBe(200);
      released = true;
    } finally {
      if (!released) await held.release();
    }
    await expect(dialog).toHaveCount(0);
    await expect(toast(page, "Notification snoozed")).toBeVisible();
    await expect(priority).toHaveCount(0);
    await expect(mainOf(commented)).toBeFocused();
  });

  expect([watch.apiFailures, watch.oldApiRequests, watch.pageErrors]).toEqual([[], [], []]);
  await expectQuietConsole(page, watch);
});

test("H20 (page): bob marks and archives notifications by the keyboard, a snooze nerve refused giving the focus back", async ({
  api,
  browserName,
  signedInPage,
}, testInfo) => {
  const { bob, slug, ref, page, watch, priority, commented, assigned, created } = await bobsNotifications(
    api,
    testInfo,
    signedInPage
  );
  const key = tabKey(browserName);
  const commentPath = await test.step("The comment's card snoozed by the keyboard, then by the pointer", async () => {
    // (whose press focuses the menu's item, never its button), nerve out of reach meanwhile (a proxy's 503, held):
    // the menu gone, its button takes no press while the snooze is out, and has the focus; refused, the card stays,
    // the focus still on its snooze button, never on the page's body (whole-branch O4).
    const commentNote = (await notificationsSent(api, bob.token, slug, 4)).find(
      (n) => n.data.change.field === "comment"
    );
    const commentPath = `/api/v0/notifications/${commentNote?.id}`;
    const snoozeComment = commented.getByRole("button", { name: `Snooze ${ref}`, exact: true });
    /** Chooses a preset as choose does, nerve's answer a proxy's 503, held till the menu has gone, then let go. */
    const refusedPreset = async (choose: () => Promise<void>) => {
      const unreachable = deferred();
      await page.route(
        (url) => url.pathname === commentPath,
        async (route) => {
          if (route.request().method() !== "PATCH") return route.fallback();
          await unreachable.promise;
          await route.fulfill({
            status: 503,
            contentType: "application/problem+json",
            body: JSON.stringify({ type: "about:blank", title: "Busy", status: 503, code: "server_busy" }),
          });
        },
        { times: 1 }
      );
      await choose();
      await expect(snoozeComment).toBeDisabled();
      await expect(page.getByRole("menu")).toHaveCount(0);
      await expect(snoozeComment).toBeFocused();
      // the keyboard opens no menu meanwhile
      await page.keyboard.press("Enter");
      await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
      await expect(page.getByRole("menu")).toHaveCount(0);
      unreachable.resolve();
      await expect(snoozeComment).toBeEnabled();
      await expect(commented).toHaveCount(1);
      await expect(snoozeComment).toBeFocused();
    };
    await snoozeComment.focus();
    await refusedPreset(() => chooseByKeyboard(page, snoozeComment, "1 day"));
    await expect(toast(page, "The server is busy. Please try again later.")).toBeVisible();
    await refusedPreset(async () => {
      await snoozeComment.click();
      await page.getByRole("menuitem", { name: "3 days", exact: true }).click();
    });
    return commentPath;
  });

  await test.step("The cards archived one by one by the keyboard, the comment's marked read first", async () => {
    // The mark's button keeps the focus while nerve marks it, and is named for the way back. Archived, a card
    // gives the focus to the next: the priority's to the comment's, that to the assignment's; the last, the
    // creation's, to the one before it; the one left, to the list.
    await priority.getByRole("button", { name: `Archive ${ref}`, exact: true }).focus();
    await page.keyboard.press("Enter");
    await expect(priority).toHaveCount(0);
    await expect(mainOf(commented)).toBeFocused();
    await pressTo(page, key, commented.getByRole("button", { name: `Mark ${ref} read`, exact: true }));
    await page.keyboard.press("Enter");
    await expect(commented.getByRole("button", { name: `Mark ${ref} unread`, exact: true })).toBeFocused();
    await pressTo(page, key, commented.getByRole("button", { name: `Archive ${ref}`, exact: true }));
    await page.keyboard.press("Enter");
    await expect(commented).toHaveCount(0);
    await expect(mainOf(assigned)).toBeFocused();
    await created.getByRole("button", { name: `Archive ${ref}`, exact: true }).focus();
    await page.keyboard.press("Enter");
    await expect(created).toHaveCount(0);
    await expect(mainOf(assigned)).toBeFocused();
    await assigned.getByRole("button", { name: `Archive ${ref}`, exact: true }).focus();
    await page.keyboard.press("Enter");
    await expect(assigned).toHaveCount(0);
    const empty = page.getByText("Updates for your subscribed work items will appear here", { exact: true });
    await expect(page.locator('div[tabindex="-1"]', { has: empty })).toBeFocused();
  });

  const refused = `503 PATCH ${commentPath}`;
  expect([watch.apiFailures, watch.oldApiRequests, watch.pageErrors]).toEqual([[refused, refused], [], []]);
  const unavailable = "Failed to load resource: the server responded with a status of 503 (Service Unavailable)";
  await expectQuietConsole(page, watch, { errors: browserName === "firefox" ? [] : [unavailable, unavailable] });
});
