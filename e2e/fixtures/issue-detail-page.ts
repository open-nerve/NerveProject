import type { Locator, Page } from "@playwright/test";
import { expect } from "@playwright/test";
import { expectArrival } from "./addresses";
import { password } from "./auth";
import { signInPath, submitSignIn } from "./auth-pages";
import { watchPage } from "./browser";
import type { ListProject } from "./issue-list-page";
import type { Issue } from "./issues";
import { descriptionOf, issueTitle } from "./locators/issue-detail";

/**
 * Waits past the pause in typing after which the page saves a description by itself (1.5 s), so that a story which finds
 * no save then knows that none is to come: what it checks is the pause itself, which no event ends.
 */
export async function pastAutosave(page: Page): Promise<void> {
  await page.waitForTimeout(2_500);
}

/**
 * Opens the actual numbered detail route, observing requests and console from the first navigation, and waits for its
 * description (descriptionMounted), whose editor comes in after the title and moves what is below it.
 */
export async function openIssueDetail(
  page: Page,
  seed: ListProject,
  issue: Pick<Issue, "id" | "sequence_id">,
  readOnlyTitle?: string
) {
  const watch = await watchPage(page);
  const path = `/${seed.slug}/browse/${seed.project.identifier}-${issue.sequence_id}`;
  await page.goto(signInPath(path));
  expect(await submitSignIn(page, seed.member.email, password)).toBe(200);
  await expectArrival(page, path);
  if (readOnlyTitle) await expect(page.getByText(readOnlyTitle, { exact: true })).toBeVisible();
  else await expect(issueTitle(page)).toBeVisible();
  await descriptionMounted(page, issue);
  return watch;
}

/**
 * Waits for the issue's description, editable or not. Its editor mounts after the title and moves the sections below it
 * down (M6-M8-13): a click there that starts earlier can press one element and release on another. Focus by keyboard
 * does not depend on their position.
 */
export async function descriptionMounted(page: Page, issue: Pick<Issue, "id">) {
  await expect(descriptionOf(page, issue.id)).toBeVisible();
}

/**
 * Expands a section below the work item's description, such as its attachments or a comment's files (M5-06i). It waits
 * for description, the editor's .ProseMirror root (editable or read-only alike), clicks trigger only if it is
 * collapsed, and confirms it expanded: a click the editor's late mount drops fails here, and is not made again. A
 * section that opens a panel (a comment's files do not) then slides open, and takes its full height at once as that
 * ends: waited for, as a click that comes in the middle of it is let go of beside what it was pressed on, and is none.
 */
export async function expandBelowDescription(description: Locator, trigger: Locator) {
  await expect(description).toBeVisible();
  if ((await trigger.getAttribute("aria-expanded")) !== "true") await trigger.click();
  await expect(trigger).toHaveAttribute("aria-expanded", "true");
  const panel = await trigger.getAttribute("aria-controls");
  if (panel) await expect(trigger.page().locator(`[id="${panel}"]`)).toHaveCSS("--collapsible-panel-height", "auto");
}
