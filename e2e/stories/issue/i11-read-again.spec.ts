/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
// A change of what hangs on a work item has the page read that work item again. All the page shows of it stays
// meanwhile: the same elements, scrolled as far as the user has read. A work item nerve no longer has for the user
// leaves with that read, at once. The list it was opened from is i3-read-again.spec.ts's.
import type { Locator, Page } from "@playwright/test";

import { projectMembershipOf, projectMemberWrites, type Api } from "../../fixtures/api";
import { failedLoads } from "../../fixtures/browser";
import { createIssueComment, createIssueReaction } from "../../fixtures/comments";
import { chooseAttachment, textFile } from "../../fixtures/content-files-page";
import { deferred } from "../../fixtures/deferred";
import { expandBelowDescription, openIssueDetail } from "../../fixtures/issue-detail-page";
import { expectListPageQuiet, openIssueList } from "../../fixtures/issue-list-page";
import { createIssue, issueDeleted, type Issue } from "../../fixtures/issues";
import { startLinkPage } from "../../fixtures/link-page";
import { commentOf, descriptionOf, issueTitle, newCommentEditor } from "../../fixtures/locators/issue-detail";
import { issueRow } from "../../fixtures/locators/issue-list";
import { closePeekButton, peekView } from "../../fixtures/locators/issue-peek";
import {
  atRest,
  follow,
  inTurn,
  memberProject,
  readAgain,
  readsAfter,
  scrollerOf,
  type MemberProject,
} from "../../fixtures/read-again";
import { answerTo, holdAnswer, readsSettled, recordApi, sentHeld } from "../../fixtures/requests";
import { expect, test } from "../../fixtures/test";
import { dismissToasts, toast } from "../../fixtures/toasts";

type Host = "detail" | "peek";

/** A work item several screens long, which the owner has given an emoji and eight remarks. */
async function longWorkItem(api: Api, { owner, project }: MemberProject): Promise<Issue> {
  const issue = await createIssue(api, owner.token, project.id, {
    name: "Long read",
    description_html: Array.from({ length: 40 }, (_, index) => `<p>Paragraph ${index + 1}</p>`).join(""),
  });
  await createIssueReaction(api, owner.token, issue.id);
  await inTurn(8, (n) => createIssueComment(api, owner.token, issue.id, `<p>Remark ${n}</p>`));
  return issue;
}

/** Opens the work item on host, and waits until all of it is read. */
async function openOn(page: Page, seed: MemberProject, issue: Issue, host: Host) {
  const recorded = recordApi(page);
  const watch = host === "detail" ? await openIssueDetail(page, seed, issue) : (await openIssueList(page, seed)).watch;
  if (host === "peek") await issueRow(page, issue.id).click();
  /** What the page shows of it, dialogs and toasts aside. */
  const region = page.locator(host === "detail" ? "main main" : "#full-screen-portal");
  const description = descriptionOf(region, issue.id);
  await expect(description).toBeVisible();
  await expect(region.getByText("Remark 8", { exact: true })).toBeVisible();
  await readsSettled(recorded);
  return { recorded, watch, region, description };
}

for (const host of ["detail", "peek"] as const)
  test(`C12 (read again): an emoji, a subscription, a link, a file, a relation and a comment leave the ${host} of a long work item as far down as it was read, its description in the same editor, with nothing shown of the reads after them`, async ({
    api,
    page,
  }, info) => {
    const seed = await memberProject(api, info);
    const issue = await longWorkItem(api, seed);
    const next = await createIssue(api, seed.owner.token, seed.project.id, { name: "Read next" });
    const source = await startLinkPage();
    source.release();
    try {
      const { recorded, watch, region, description } = await openOn(page, seed, issue, host);
      const button = (name: string | RegExp) => region.getByRole("button", { name, exact: true });
      // Its files are read for the first time as they are first shown, which their section says.
      const attachments = button(/^Attachments \d+$/);
      const files = attachments.locator("xpath=../following-sibling::*[1]");
      await expandBelowDescription(description, attachments);
      await expect(files.getByText("No attachments.", { exact: true })).toBeVisible();
      const body = await scrollerOf(description);
      const changed = await follow(region, { body, description: (await description.elementHandle())! });
      const reads = readsAfter(issue);
      /** Scrolls the body to control, and has act change the work item from there: it stays where it was scrolled. */
      const stays = async (control: Locator, following: readonly string[], act: () => Promise<void>) => {
        await dismissToasts(page);
        await control.evaluate((element) => element.scrollIntoView({ block: "center" }));
        const before = await atRest(body);
        expect(before.top, "how far the body is scrolled down").toBeGreaterThan(0);
        await readAgain(page, recorded, following, act);
        expect((await atRest(body)).top, "how far it is after that").toBe(before.top);
        expect(await changed()).toEqual([]);
      };

      // What is pressed keeps the focus, though what it says has changed.
      await stays(button("👍\uFE0F 1"), reads, async () => {
        await button("👍\uFE0F 1").press("Enter");
        await expect(button("👍\uFE0F 2")).toBeVisible();
      });
      await expect(button("👍\uFE0F 2")).toBeFocused();
      await stays(button("Subscribe"), reads.slice(0, 1), async () => {
        await button("Subscribe").press("Enter");
        await expect(button("Unsubscribe")).toBeVisible();
      });
      await expect(button("Unsubscribe")).toBeFocused();

      await stays(button("Add link"), reads, async () => {
        const form = page.getByRole("dialog", { name: "Add link", exact: true });
        await button("Add link").click();
        await form.getByRole("textbox", { name: "URL", exact: true }).fill(source.url);
        await form.getByRole("button", { name: "Add Link", exact: true }).click();
        await expect(form).toHaveCount(0);
        // The links are read again until nerve has looked up what the page linked to is called.
        await expect(button("Links 1").locator("../..")).toContainText("Release & notes", { timeout: 10_000 });
      });

      await stays(files.getByRole("button", { name: "Upload file", exact: true }), reads, async () => {
        await chooseAttachment(page, files, textFile("notes.txt", "what was read"));
        await expect(toast(page, "File uploaded.")).toBeVisible();
        await expect(files.getByRole("button", { name: "Download notes.txt", exact: true })).toBeVisible();
      });

      await stays(button("Add relation"), reads, async () => {
        const search = page.getByRole("dialog", { name: "Add existing work item", exact: true });
        await button("Add relation").click();
        await page.getByRole("menuitem", { name: "Relates to", exact: true }).click();
        await search.getByRole("option").filter({ hasText: next.name }).click();
        await search.getByRole("button", { name: "Add selected work items", exact: true }).click();
        await expect(search).toHaveCount(0);
        // Its section opens for it, beside the one the user has opened.
        await expect(button("Relations 1")).toHaveAttribute("aria-expanded", "true");
        await expect(attachments).toHaveAttribute("aria-expanded", "true");
        await expandBelowDescription(description, button("Relations 1"));
      });

      // A comment, from the body's end. It comes in above the composer, which goes down by its height at most, and in
      // which the user can go on.
      const composer = newCommentEditor(region, issue.id);
      await dismissToasts(page);
      await composer.click();
      await page.keyboard.insertText("Read to its end");
      await body.evaluate((element) => element.scrollTo(0, element.scrollHeight));
      const before = await atRest(body);
      await readAgain(page, recorded, reads, async () => {
        const sent = await answerTo(page, "POST", `/api/v0/issues/${issue.id}/comments`, () =>
          button("Comment").click()
        );
        const { id } = await sent.json();
        await expect(commentOf(region, id)).toContainText("Read to its end");
      });
      const after = await atRest(body);
      expect(after.top, "how far the body is scrolled down").toBeGreaterThanOrEqual(before.top);
      expect(after.top - before.top, "how much further it is").toBeLessThanOrEqual(after.height - before.height);
      await expect(composer).toBeEmpty();
      await expect(composer).toBeFocused();
      await expect(composer).toBeInViewport();
      expect(await changed()).toEqual([]);
      await expectListPageQuiet(page, watch);
    } finally {
      await source.close();
    }
  });

for (const [cause, host] of [
  ["whose project the member is removed from", "detail"],
  ["that is deleted", "peek"],
] as const)
  test(`C12 (read again): a work item ${cause} while their emoji to it is on its way leaves the ${host} as soon as it is read again, and the page says that it does not exist`, async ({
    api,
    browserName,
    page,
  }, info) => {
    const seed = await memberProject(api, info);
    const { owner, member, project } = seed;
    const issue = await longWorkItem(api, seed);
    const { recorded, watch, region, description } = await openOn(page, seed, issue, host);
    const reactions = `/api/v0/issues/${issue.id}/reactions`;
    const stored = deferred();
    const release = await holdAnswer(page, "POST", reactions, 1, stored.resolve);
    await region.getByRole("button", { name: "👍\uFE0F 1", exact: true }).press("Enter");
    // nerve has the emoji before it no longer has the work item for the member; the page knows neither yet.
    await stored.promise;
    if (host === "peek") expect(await issueDeleted(api, owner.token, issue.id)).toEqual({ status: 204 });
    else {
      const membership = await projectMembershipOf(api, owner.token, project.id, member.id);
      expect(await projectMemberWrites(api, project.id).remove(owner.token, membership)).toEqual({ status: 204 });
    }
    await expect(description).toBeVisible();
    await readAgain(page, recorded, readsAfter(issue), async () => {
      expect((await answerTo(page, "POST", reactions, release)).status()).toBe(201);
    });
    await expect(description).toHaveCount(0);
    await expect(region.getByText("Remark 1", { exact: true })).toHaveCount(0);
    await expect(
      region.getByText(
        host === "detail" ? "Work item does not exist" : "The work item does not exist, or you cannot see it."
      )
    ).toBeVisible();
    if (host === "peek") await expect(issueRow(page, issue.id)).toHaveCount(0);
    const failures = watch.apiFailures;
    expect(new Set(failures)).toEqual(new Set(readsAfter(issue).map((path) => `404 GET ${path}`)));
    const errors = failedLoads(browserName, ...failures.map(() => 404));
    await expectListPageQuiet(page, watch, { failures, errors });
  });

test("C12 (read again): a press on the peek's close button, begun as the work item is read and ended once it is, closes the peek", async ({
  api,
  page,
}, info) => {
  const seed = await memberProject(api, info);
  const issue = await createIssue(api, seed.owner.token, seed.project.id, { name: "Read meanwhile" });
  await openIssueList(page, seed);
  const path = `/api/v0/issues/${issue.id}`;
  const read = await sentHeld(page, "GET", path, () => issueRow(page, issue.id).click());
  const peek = peekView(page);
  await closePeekButton(peek).hover();
  await page.mouse.down();
  await read.release();
  await expect(issueTitle(peek)).toBeVisible();
  await page.mouse.up();
  await expect(peek).toBeEmpty();
});
