import type { Page } from "@playwright/test";

import { createLabel } from "../../fixtures/api";
import { expectQuietConsole, watchPage } from "../../fixtures/browser";
import { createIssueComment } from "../../fixtures/comments";
import { createIssue, issueSubscribed, updateIssue } from "../../fixtures/issues";
import { displayButton } from "../../fixtures/locators/list-controls";
import { APP, WORKSPACE, valued } from "../../fixtures/mounts";
import {
  cardItems,
  cardSaying,
  countRead,
  listRead,
  notificationWorld,
  notificationsPath,
  unreadReach,
} from "../../fixtures/notification-pages";
import { notificationUpdated, notificationsSent } from "../../fixtures/notifications";
import { recordApi, sentTo } from "../../fixtures/requests";
import { expect, test } from "../../fixtures/test";
import { toast } from "../../fixtures/toasts";

// H5's page version (M7 design 2, 3.4; P4 spec 2.2, 2.5, 2.6, 2.11, R7, R9, R10, R21, R25, re-93 m6, m12): a
// receiver's notifications page lists them a hundred at a time. Its two tabs say their unread, 99+ past 99; "Load
// more" reads the next page by nerve's cursor, and Refresh the first page again in place of every page held. The all
// tab's type filter chooses its senders, each a pill, which Clear all clears; the mentions tab never sends a type, and
// keeps the all tab's choice for its return. The view menu lists the unread alone, the archived alone or the snoozed
// alone, the archived and the snoozed never both; a snoozed card offers no archive, an archived one no snooze. Each
// is one read of the list, as its query says it; Mark all read sends the tab and the filters the page holds, the types
// only when there are some. Each tab says when it lists none; a page whose cards were all archived away still offers
// "Load more" while nerve has given a cursor. Opened anew, the page reads the app's start, the workspace's and the
// list's first page alone. The API version is h5-h7-notification-inbox.spec.ts.

/** A mention of the account of id, as the editor writes it. */
const mentionOf = (id: string) =>
  `<mention-component entity_name="user_mention" entity_identifier="${id}"></mention-component>`;

/** The empty states of the two tabs. */
const NONE = {
  all: "Updates for your subscribed work items will appear here",
  mentions: "Mentions for your work items will appear here",
};

/** Opens the menu of the page's head named menu and toggles its item, then closes it by Escape. */
async function toggleIn(page: Page, menu: "Inbox Filters" | "Display", item: string): Promise<void> {
  await page.getByRole("button", { name: menu, exact: true }).click();
  await page.getByRole("button", { name: item, exact: true }).click();
  await page.keyboard.press("Escape");
}

test("H5 (page): bob's notifications page pages by Load more, and its filters, views, tabs and Mark all read", async ({
  api,
  signedInPage,
}, testInfo) => {
  const { alice, bob, walt, slug, web } = await notificationWorld(api, testInfo);
  const { fix, fixCreated } =
    await test.step("Fix, alice's, assigned to bob: two notifications of his, as its assignee", async () => {
      const fix = await createIssue(api, alice.token, web.id, { name: "Fix", assignee_ids: [bob.id] });
      const fixCreated = (await notificationsSent(api, bob.token, slug, 2)).find(
        (n) => n.data.change.field === "issue"
      );
      return { fix, fixCreated };
    });
  await test.step("Plan, bob's, renamed by alice: one of his, as its creator", async () => {
    const plan = await createIssue(api, bob.token, web.id, { name: "Plan" });
    await updateIssue(api, alice.token, plan.id, { name: "Plan B" });
    await notificationsSent(api, bob.token, slug, 3);
  });
  const many =
    await test.step("Many, alice's, which bob subscribes to once its creation is sent (to walt", async () => {
      // Its assignee: nerve reads who subscribes as it sends): its hundred labels, added in one change (label_ids
      // names at most 100), send him one each, as a subscriber; her comment on it mentions him, his mentions tab's
      // alone.
      const many = await createIssue(api, alice.token, web.id, { name: "Many", assignee_ids: [walt.id] });
      await notificationsSent(api, walt.token, slug, 2);
      expect(await issueSubscribed(api, bob.token, many.id)).toEqual({ status: 204 });
      const labels = await Promise.all(
        Array.from({ length: 100 }, (_, index) =>
          createLabel(api, alice.token, web.id, { name: `L${String(index + 1).padStart(3, "0")}` })
        )
      );
      await updateIssue(api, alice.token, many.id, { label_ids: labels.map((label) => label.id) });
      await createIssueComment(api, alice.token, many.id, `<p>Hi</p>${mentionOf(bob.id)}`);
      await unreadReach(api, bob.token, slug, { all: 103, mentions: 1 });
      return many;
    });
  await test.step("Fix's creation, snoozed for a day: the snoozed view's", async () => {
    const tomorrow = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
    expect((await notificationUpdated(api, bob.token, fixCreated?.id ?? "", { snoozed_till: tomorrow })).status).toBe(
      200
    );
    await unreadReach(api, bob.token, slug, { all: 102, mentions: 1 });
  });

  const first = "tab=all&archived=false&snoozed=false&limit=100";
  const { page, watch, cards, more, tabs, asked } =
    await test.step("Opened anew: the app's start, the workspace's and the all tab's first page", async () => {
      // A hundred of the hundred and two, and "Load more"; the tabs and the inbox's link say their unread.
      const page = await signedInPage(bob.tokens);
      const watch = await watchPage(page);
      const opened = recordApi(page);
      await page.goto(notificationsPath(slug));
      const cards = cardItems(page);
      const more = page.getByRole("button", { name: "Load more", exact: true });
      await expect(cards).toHaveCount(100);
      await expect(more).toBeVisible();
      await expect.poll(opened).toEqual({
        pending: 0,
        requests: [
          ...APP,
          ...WORKSPACE.map((request) => valued(request, { [slug]: "{slug}" })),
          listRead(slug, first),
        ].toSorted(),
      });
      const tabs = page.getByRole("tab");
      await expect(tabs.nth(0)).toHaveAccessibleName("All, 99+ unread");
      await expect(tabs.nth(1)).toHaveAccessibleName("Mentions, 1 unread");
      await expect(page.getByRole("link", { name: "Inbox, 103 unread", exact: true })).toBeVisible();
      /** Runs act, then checks that the page sent requests alone, once the list shows count cards. */
      const asked = async (act: () => Promise<void>, count: number, requests: string[]) => {
        const sent = recordApi(page);
        await act();
        await expect(cards).toHaveCount(count);
        await expect.poll(sent).toEqual({ pending: 0, requests: requests.toSorted() });
      };
      return { page, watch, cards, more, tabs, asked };
    });

  const cursor = await test.step(`Load more: the rest, by nerve's cursor, and no more "Load more"`, async () => {
    // Refresh: the first hundred again, and the counts.
    const cursorAsked = page.waitForRequest((request) => new URL(request.url()).searchParams.has("cursor"));
    await more.click();
    const cursor = new URL((await cursorAsked).url()).searchParams.get("cursor") ?? "";
    await expect(cards).toHaveCount(102);
    await expect(more).toHaveCount(0);
    await expect(cards.nth(100).getByRole("button").first(), "the first that came").toBeFocused();
    await expect(cardSaying(page, "Alice renamed the work item to Plan B")).toHaveCount(1);
    const refreshed = recordApi(page);
    await page.getByRole("button", { name: "Refresh", exact: true }).click();
    await expect(more).toBeVisible();
    await expect(cards).toHaveCount(100);
    await expect.poll(refreshed).toEqual({ pending: 0, requests: [listRead(slug, first), countRead(slug)].toSorted() });
    return cursor;
  });

  await test.step("The type filter: assigned to him, then created by him too, each a pill and a read of the list", async () => {
    await asked(() => toggleIn(page, "Inbox Filters", "Assigned to me"), 1, [
      listRead(slug, "tab=all&type=assigned&archived=false&snoozed=false&limit=100"),
    ]);
    await asked(() => toggleIn(page, "Inbox Filters", "Created by me"), 2, [
      listRead(slug, "tab=all&type=assigned,created&archived=false&snoozed=false&limit=100"),
    ]);
    await expect(page.getByRole("button", { name: /^Remove / })).toHaveText(["Assigned to me", "Created by me"]);
  });
  const markAll = page.getByRole("button", { name: "Mark all as read", exact: true });
  const markAllPath = `/api/v0/workspaces/${slug}/notifications/mark-all-read`;
  await test.step("Mark all read sends the tab and the types: the two marked, said", async () => {
    const markedTyped = await sentTo(page, "POST", markAllPath, () => markAll.click());
    expect(markedTyped.body).toEqual({ tab: "all", type: ["assigned", "created"], archived: false, snoozed: false });
    await expect(toast(page, "2 notifications marked as read")).toBeVisible();
    await expect(tabs.nth(0)).toHaveAccessibleName("All, 99+ unread");
  });

  await test.step("The mentions tab: no type filter, no pill, no type sent, in the list's read nor in Mark all read", async () => {
    await asked(() => page.getByRole("tab", { name: "Mentions, 1 unread", exact: true }).click(), 1, [
      listRead(slug, "tab=mentions&archived=false&snoozed=false&limit=100"),
    ]);
    await expect(page.getByRole("button", { name: "Inbox Filters", exact: true })).toHaveCount(0);
    await expect(page.getByRole("button", { name: /^Remove / })).toHaveCount(0);
    const markedMentions = await sentTo(page, "POST", markAllPath, () => markAll.click());
    expect(markedMentions.body).toEqual({ tab: "mentions", archived: false, snoozed: false });
    await expect(toast(page, "1 notification marked as read")).toBeVisible();
    await expect(tabs.nth(1)).toHaveAccessibleName("Mentions");
  });
  await test.step("Unread alone: none, the mentions tab's empty state", async () => {
    await asked(() => toggleIn(page, "Display", "Show unread"), 0, [
      listRead(slug, "tab=mentions&read=false&archived=false&snoozed=false&limit=100"),
    ]);
    await expect(page.getByText(NONE.mentions, { exact: true })).toBeVisible();
  });

  await test.step("Back in the all tab, its types kept: unread among them, none, its empty state", async () => {
    // Clear all lists the hundred unread.
    await asked(() => tabs.nth(0).click(), 0, [
      listRead(slug, "tab=all&type=assigned,created&read=false&archived=false&snoozed=false&limit=100"),
    ]);
    await expect(page.getByText(NONE.all, { exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: /^Remove / })).toHaveText(["Assigned to me", "Created by me"]);
    await asked(() => page.getByRole("button", { name: "Clear all", exact: true }).click(), 100, [
      listRead(slug, "tab=all&read=false&archived=false&snoozed=false&limit=100"),
    ]);
    await expect(more).toHaveCount(0);
    await expect(page.getByRole("button", { name: /^Remove / })).toHaveCount(0);
  });

  await test.step("The snoozed alone: Fix's creation, which offers a snooze and no archive; the archived alone turns it off", async () => {
    // None.
    await toggleIn(page, "Display", "Show unread");
    await asked(() => toggleIn(page, "Display", "Show snoozed"), 1, [
      listRead(slug, "tab=all&archived=false&snoozed=true&limit=100"),
    ]);
    const snoozedCard = cardSaying(page, "Alice created the work item");
    await expect(
      snoozedCard.getByRole("button", { name: `Snooze WEB-${fix.sequence_id} Fix`, exact: true })
    ).toHaveCount(1);
    await expect(snoozedCard.getByRole("button", { name: /^(Archive|Unarchive) / })).toHaveCount(0);
    await asked(() => toggleIn(page, "Display", "Show archived"), 0, [
      listRead(slug, "tab=all&archived=true&snoozed=false&limit=100"),
    ]);
    await displayButton(page).click();
    await expect(page.getByRole("button", { name: "Show archived", exact: true })).toHaveAttribute(
      "aria-pressed",
      "true"
    );
    await expect(page.getByRole("button", { name: "Show snoozed", exact: true })).toHaveAttribute(
      "aria-pressed",
      "false"
    );
    await page.keyboard.press("Escape");
    await expect(page.getByText(NONE.all, { exact: true })).toBeVisible();
  });

  await test.step("The default view's first hundred, every one archived by its card (pressed in the page, all at once)", async () => {
    // None shown, "Load more" still, which reads the rest. The store sends the hundred changes one at a time, each
    // followed by a read of the counts: a while in Firefox and WebKit. The view shows the hundred it held while it
    // is read again: that is answered first, as it would bring in the rest for each archived before it.
    await asked(() => toggleIn(page, "Display", "Show archived"), 100, [listRead(slug, first)]);
    const archives = page.getByRole("button", { name: `Archive WEB-${many.sequence_id} Many`, exact: true });
    await archives.evaluateAll((buttons) => buttons.forEach((button) => (button as HTMLButtonElement).click()));
    await expect(cards).toHaveCount(0, { timeout: 30_000 });
    await expect(more).toBeVisible();
    await expect(page.getByText(NONE.all, { exact: true })).toHaveCount(0);
    await asked(() => more.click(), 2, [
      listRead(slug, `tab=all&archived=false&snoozed=false&limit=100&cursor=${encodeURIComponent(cursor)}`),
    ]);
    await expect(page.getByRole("link", { name: "Inbox", exact: true })).toBeVisible();
  });

  await test.step("The archived alone: the hundred, each offering unarchive and no snooze", async () => {
    await asked(() => toggleIn(page, "Display", "Show archived"), 100, [
      listRead(slug, "tab=all&archived=true&snoozed=false&limit=100"),
    ]);
    const archivedCard = cardSaying(page, "Alice added the label L001");
    await expect(archivedCard.getByRole("button", { name: `Unarchive WEB-${many.sequence_id} Many` })).toHaveCount(1);
    await expect(archivedCard.getByRole("button", { name: /^Snooze / })).toHaveCount(0);
  });
  await test.step("Mark all read there sends the tab and the archived view, and no type, none being chosen", async () => {
    // The hundred marked.
    const markedArchived = await sentTo(page, "POST", markAllPath, () => markAll.click());
    expect(markedArchived.body).toEqual({ tab: "all", archived: true, snoozed: false });
    await expect(toast(page, "100 notifications marked as read")).toBeVisible();
    expect([watch.apiFailures, watch.oldApiRequests, watch.pageErrors]).toEqual([[], [], []]);
    await expectQuietConsole(page, watch);
  });
});
