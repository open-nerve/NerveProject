import { expect, type Locator, type Page, type TestInfo } from "@playwright/test";

import { addProjectMembers, createProject, createWorkspace, inviteAndAccept, slugFor, type Api } from "./api";
import { unreadNotifications } from "./notifications";
import { person } from "./people";

// The notifications page and the subscription's places (M7 P4 spec 2.6, 2.11), as a person uses them: their
// addresses, what a story finds on them, and the world of their stories.

/**
 * The world of the notification pages' stories: alice's workspace Acme and its project Web, secret (network 0: who
 * leaves it no longer sees it, and nerve answers what he asks of it as not found), of which bob and walt are members
 * too; each named, alice "Alice", bob "Bob", walt "Walt".
 */
export async function notificationWorld(api: Api, testInfo: TestInfo) {
  const [alice, bob, walt] = await Promise.all([
    person(api, testInfo, "alice", "Alice"),
    person(api, testInfo, "bob", "Bob"),
    person(api, testInfo, "walt", "Walt"),
  ]);
  const slug = slugFor(testInfo);
  await createWorkspace(api, alice.token, { name: "Acme", slug });
  await inviteAndAccept(api, alice.token, slug, { email: bob.email, token: bob.token }, 15);
  await inviteAndAccept(api, alice.token, slug, { email: walt.email, token: walt.token }, 15);
  const web = await createProject(api, alice.token, slug, { name: "Web", identifier: "WEB", network: 0 });
  await addProjectMembers(api, alice.token, web.id, [
    { member_id: bob.id, role: 15 },
    { member_id: walt.id, role: 15 },
  ]);
  return { alice, bob, walt, slug, web };
}

/** The address of the notifications page of the workspace of slug. */
export function notificationsPath(slug: string): string {
  return `/${slug}/notifications`;
}

/** The address of the detail page of the work item <identifier>-<sequence> of the workspace of slug. */
export function detailPath(slug: string, identifier: string, sequence: number): string {
  return `/${slug}/browse/${identifier}-${sequence}`;
}

/**
 * The request of the notifications page's list of the workspace of slug as recordApi records it, its query as the page
 * sends it (P4 spec 2.2's listQuery: tab, type, read, archived, snoozed, limit, cursor, in that order).
 */
export function listRead(slug: string, query: string): string {
  return `GET /api/v0/workspaces/${slug}/notifications?${query}`;
}

/** The request of the unread counts of the workspace of slug, as recordApi records it. */
export function countRead(slug: string): string {
  return `GET /api/v0/workspaces/${slug}/notifications/unread-count`;
}

/** Waits, a bounded while, until the caller of token's unread counts in the workspace of slug are counts. */
export async function unreadReach(api: Api, token: string, slug: string, counts: { all: number; mentions: number }) {
  await expect
    .poll(() => unreadNotifications(api, token, slug), { timeout: 10_000, intervals: [50, 100], message: "the counts" })
    .toEqual(counts);
}

/** The cards of the notifications page's list, in its order. */
export function cardItems(page: Page): Locator {
  return page.locator("li[data-notification-id]");
}

/**
 * What each card of the notifications page's list says, in the list's order, as its main button shows it: the text of
 * each of its lines, the unread dot's words and the picture's letter among them, apart by " | ".
 */
export async function shownCards(page: Page): Promise<string[]> {
  return cardItems(page).evaluateAll((cards) =>
    cards.map((card) => {
      const main = card.querySelector("button");
      return (main?.innerText ?? "")
        .split("\n")
        .map((line) => line.trim())
        .filter((line) => line !== "")
        .join(" | ");
    })
  );
}

/** The card of the notifications page's list whose main button shows text. */
export function cardSaying(page: Page, text: string): Locator {
  return cardItems(page).filter({ has: page.getByRole("button").filter({ hasText: text }) });
}

/** The notifications page's preview, beside its list: the region named so. */
function previewPane(page: Page): Locator {
  return page.getByRole("region", { name: "Preview", exact: true });
}

/**
 * Checks whether the actions of a card of the notifications page's list show, by the one named name: they show, and a
 * press there is theirs, as the card is hovered or holds the focus; else they are transparent (opacity 0, its own or an
 * ancestor's), and a press there is not theirs; on their way to showing they show.
 */
export async function expectActionsShown(card: Locator, name: string, shown: boolean): Promise<void> {
  const action = card.getByRole("button", { name, exact: true });
  await expect
    .poll(
      () =>
        action.evaluate((button) => {
          const { x, y, width, height } = button.getBoundingClientRect();
          return {
            shown: button.checkVisibility({ opacityProperty: true }),
            pressed: button.contains(document.elementFromPoint(x + width / 2, y + height / 2)),
          };
        }),
      { message: `${name} ${shown ? "shown" : "hidden"}` }
    )
    .toEqual({ shown, pressed: shown });
}

/**
 * Checks that the notifications page's preview shows that nothing is selected: its picture alone, no work item, no
 * control and no wait (never a blank pane, re-93 I4).
 */
export async function expectNothingSelected(page: Page): Promise<void> {
  const pane = previewPane(page);
  await expect(pane.locator("svg")).toBeVisible();
  await expect(pane.getByRole("button")).toHaveCount(0);
  await expect(pane.getByRole("status")).toHaveCount(0);
  await expect(pane).toHaveText("");
}
