import { expect, type Browser, type Locator, type Page, type Response } from "@playwright/test";

import type { WorkspaceInvitation } from "./api";
import { password, signInContext, type AuthTokens } from "./auth";
import { submitSignIn } from "./auth-pages";
import { watchPage, type PageWatch } from "./browser";
import { modalDialog, pageBehindHidden, sentWithin } from "./dialogs";
import { deleteButton } from "./locators/controls";
import { workspaceMenuButton } from "./locators/workspace-menu";
import { answerTo, expectListBesideButton, sentTo } from "./settings-pages";

// The workspace's pages (M3 design 7.5), as a person uses them.

/**
 * A page of a browser of its own, signed in with tokens at the nerve of baseURL: another person's, beside the test's
 * page, on the clock of timezoneId when given (the machine's otherwise). Its context closes when the test's function
 * returned by it is called.
 */
export async function anotherBrowser(
  browser: Browser,
  baseURL: string,
  tokens: AuthTokens,
  timezoneId?: string
): Promise<{ page: Page; close: () => Promise<void> }> {
  const context = await browser.newContext({ baseURL, timezoneId });
  await signInContext(context, baseURL, tokens);
  return { page: await context.newPage(), close: () => context.close() };
}

/**
 * Signs the account of email in through the sign-in form, in a browser of its own at the nerve of baseURL, watched
 * from its first page: resolves once nerve has let it in. Its context closes when the function returned is called.
 */
export async function signInAnew(
  browser: Browser,
  baseURL: string,
  email: string
): Promise<{ page: Page; watch: PageWatch; close: () => Promise<void> }> {
  const context = await browser.newContext({ baseURL });
  const page = await context.newPage();
  const watch = await watchPage(page);
  await page.goto("/");
  expect(await submitSignIn(page, email, password), `the sign-in of ${email}`).toBe(200);
  return { page, watch, close: () => context.close() };
}

/**
 * Opens the workspace of id through the workspace menu of page, which shows a workspace: resolves with what the page
 * sent as the workspace opened last, and nerve's answer.
 */
export async function switchWorkspace(page: Page, id: string): Promise<{ body: unknown; answer: Response }> {
  await workspaceMenuButton(page).click();
  return sentTo(page, "PATCH", "/api/v0/me/profile", () => page.locator(`a[id="${id}"]`).click());
}

/**
 * Confirms the deletion of the workspace whose name is name on its general page, which page shows: the admin opens the
 * deletion, whose dialog its title names, types the name and the words that confirm it, and confirms. Resolves once the
 * confirmation is clicked, not waiting for nerve's answer.
 */
export async function confirmDeletion(page: Page, name: string): Promise<void> {
  await deleteButton(page).click();
  await expect(modalDialog(page)).toHaveAccessibleName("Are you sure you want to delete this workspace?");
  await page.locator("#workspaceName").fill(name);
  await page.locator("#confirmDelete").fill("delete my workspace");
  await page.getByRole("button", { name: "Confirm", exact: true }).click();
}

/**
 * Deletes the workspace of slug, whose name is name, from its general page, which page shows (confirmDeletion).
 * Resolves with nerve's answer to the deletion.
 */
export function deleteFromGeneralPage(page: Page, slug: string, name: string): Promise<Response> {
  return answerTo(page, "DELETE", `/api/v0/workspaces/${slug}`, () => confirmDeletion(page, name));
}

/**
 * Picks a time zone on the workspace's general page, which page shows, by the keyboard alone (M3 design 7.7, the M2
 * closeout's section 14): once the zones have been read, which enables it, Tab reaches the select's button, named by the
 * zone current, from the size's (the address between them is disabled); Enter opens the list beside it with its search
 * focused; Escape closes it and gives the button the focus back; then typed filters the list, and the arrows and Enter
 * pick its first option, which closes it.
 */
export async function pickTimeZone(page: Page, current: string, typed: string): Promise<void> {
  const timezone = page.getByRole("button", { name: current });
  await expect(timezone).toBeEnabled();
  await page.keyboard.press("Tab");
  await expect(timezone).toBeFocused();
  await page.keyboard.press("Enter");
  await expectListBesideButton(page, timezone);
  await expect(page.getByRole("combobox", { name: "Search" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("listbox")).toHaveCount(0);
  await expect(timezone).toBeFocused();
  await page.keyboard.press("Enter");
  await page.keyboard.type(typed);
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("listbox")).toHaveCount(0);
}

/** The row of the members page, which page shows, of the member whose address is email. */
export function memberRow(page: Page, email: string): Locator {
  return page.locator("tr", { hasText: email });
}

/**
 * Picks the role named to in the role select of the row of email on the members page, which page shows and where the
 * select shows the role named from: resolves with what the page sent to the membership of id, and nerve's answer.
 */
export async function pickRole(
  page: Page,
  email: string,
  id: string,
  role: { from: string; to: string }
): Promise<{ body: unknown; answer: Response }> {
  await memberRow(page, email).getByRole("button", { name: role.from, exact: true }).click();
  return sentTo(page, "PATCH", `/api/v0/workspace-members/${id}`, () =>
    page.getByRole("option", { name: role.to, exact: true }).click()
  );
}

/**
 * Asks to end a membership from the members page, which page shows: opens the menu of the row of email (the row's one
 * menu, whatever the page's language names it) and picks its entry, as the page's language names it (Leave on the
 * caller's own row, Remove on another's), which opens the dialog that asks.
 */
export async function askToEndMembership(page: Page, email: string, entry: string): Promise<void> {
  await memberRow(page, email).locator('button[aria-haspopup="menu"]').click();
  await page.getByRole("menuitem", { name: entry, exact: true }).click();
}

/**
 * Ends a membership from the members page, which page shows: asks it (askToEndMembership) and confirms it in the
 * dialog that asks. Resolves with nerve's answer to the request of method to path that the page sends.
 */
export async function endMembership(
  page: Page,
  email: string,
  entry: string,
  request: { method: string; path: string }
): Promise<Response> {
  await askToEndMembership(page, email, entry);
  return answerTo(page, request.method, request.path, () =>
    page.getByRole("dialog").getByRole("button", { name: entry, exact: true }).click()
  );
}

/** The path of an invitation's link (M3 design 7.4): the invitation page, with its id and its token in the query. */
export function invitationLinkOf(invitation: Pick<WorkspaceInvitation, "id" | "token">): string {
  return `/workspace-invitations?invitation_id=${invitation.id}&token=${invitation.token}`;
}

/**
 * The row of the members page's invitations, which page shows, of the invitation to email: the one that has its address
 * as its heading, whatever the page's language.
 */
export function invitationRow(page: Page, email: string): Locator {
  return page.locator("div.group", { has: page.getByRole("heading", { name: email, exact: true }) });
}

/**
 * The row at index of the members page's invitation form, which page shows: its address, its role's select, and the
 * reason nerve refused the row, under its address.
 */
export function invitationFormRow(page: Page, index: number): Locator {
  // the innermost element that holds the row's address and a button, its role's select: rows come after the list that
  // holds them
  return page
    .getByRole("dialog")
    .locator("div")
    .filter({ has: page.locator(`[id="invitations.${index}.email"]`) })
    .filter({ has: page.getByRole("button") })
    .last();
}

/**
 * Sends invitations from the members page, which page shows to an admin of the workspace of slug: opens the form, a
 * dialog its title names, types each address in a row of its own and picks its role by its label, and sends them.
 * Resolves with what the page sent, and nerve's answer. A role other than Member is picked by the keyboard: Enter on
 * its select (CustomSelect's own button) opens its list, and sends no form.
 */
export async function sendInvitations(
  page: Page,
  slug: string,
  rows: { email: string; role: string }[]
): Promise<{ body: unknown; answer: Response }> {
  const path = `/api/v0/workspaces/${slug}/invitations`;
  await page.getByRole("button", { name: "Add member" }).click();
  await expect(modalDialog(page)).toHaveAccessibleName("Invite people to collaborate");
  const form = page.getByRole("dialog");
  // the rows one after another: the form adds a row once the one before it is typed
  await rows.reduce(async (before, { email, role }, index) => {
    await before;
    if (index > 0) await form.getByRole("button", { name: "Add more" }).click();
    await form.locator(`[id="invitations.${index}.email"]`).fill(email);
    // a row holds Member as it is added; its role's select is its first button (its removal's comes after it)
    if (role !== "Member") {
      await invitationFormRow(page, index).getByRole("button").first().focus();
      expect(await sentWithin(page, "POST", path, () => page.keyboard.press("Enter")), "sent by the Enter").toBe(false);
      await expect(page.getByRole("option", { name: role, exact: true })).toBeVisible();
      // the list, open in the dialog, leaves the page behind it hidden, as the dialog has it
      expect(await pageBehindHidden(page), "the page behind hidden while the role list is open").toBe(true);
      await page.getByRole("option", { name: role, exact: true }).click();
    }
  }, Promise.resolve());
  return sentTo(page, "POST", path, () => form.getByRole("button", { name: "Send invitations" }).click());
}

/**
 * Deletes the invitation to email from the members page, which page shows: its row's menu, Remove, and the dialog that
 * asks. Resolves with nerve's answer to the request of method to path that the page sends.
 */
export async function removeInvitation(
  page: Page,
  email: string,
  request: { method: string; path: string }
): Promise<Response> {
  await invitationRow(page, email).getByRole("button", { name: "Options" }).click();
  await page.getByText("Remove", { exact: true }).click();
  return answerTo(page, request.method, request.path, () =>
    page.getByRole("dialog").getByRole("button", { name: "Remove", exact: true }).click()
  );
}
