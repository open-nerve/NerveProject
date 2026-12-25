/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
// A change of what hangs on a work item has the page read that work item again. All the page shows of it stays
// meanwhile, and so does the list it was opened from: the same elements, scrolled as far as the user has read. A work
// item nerve no longer has for the user leaves with that read, at once.
import type { ElementHandle, Locator, Page, TestInfo } from "@playwright/test";

import {
  addProjectMembers,
  changeProject,
  inviteAndAccept,
  projectMembershipOf,
  projectMemberWrites,
  readProjectPreferences,
  type Api,
} from "../../fixtures/api";
import { accountId, emailFor } from "../../fixtures/auth";
import { createIssueComment, createIssueReaction } from "../../fixtures/comments";
import { chooseAttachment, textFile } from "../../fixtures/content-files-page";
import { dismissToasts, failedLoads, recordApi, toast } from "../../fixtures/cycle-pages";
import { deferred } from "../../fixtures/deferred";
import { expandBelowDescription, openIssueDetail } from "../../fixtures/issue-detail-page";
import {
  expectListOrder,
  expectListPageQuiet,
  issueListProject,
  listGroup,
  openIssueList,
  saveListPreferences,
} from "../../fixtures/issue-list-page";
import { createIssue, issueDeleted, type Issue } from "../../fixtures/issues";
import { startLinkPage } from "../../fixtures/link-page";
import { answerTo, holdAnswer, registerOnboarded } from "../../fixtures/settings-pages";
import { expect, test } from "../../fixtures/test";
import { settled } from "../../fixtures/workspace-view-pages";

type Host = "detail" | "peek";
type Recorded = ReturnType<typeof recordApi>;

/** Makes count things one after another, so that they stand in the order of their numbers, from 1. */
async function inTurn<T>(count: number, make: (n: number) => Promise<T>): Promise<T[]> {
  const made: T[] = [];
  await Array.from({ length: count }, (_, index) => index + 1).reduce(async (previous, n) => {
    await previous;
    made.push(await make(n));
  }, Promise.resolve());
  return made;
}

/**
 * The project of the list page's stories, private; its page is another member's than the owner's, who makes what is in
 * it.
 */
async function memberProject(api: Api, info: TestInfo) {
  const { member: owner, ...seed } = await issueListProject(api, info);
  expect((await changeProject(api, owner.token, seed.project.id, { network: 0 })).status).toBe(200);
  const email = emailFor(info, "reader");
  const { access_token: token } = await registerOnboarded(api, email);
  const member = { email, token, id: await accountId(api, token) };
  await inviteAndAccept(api, owner.token, seed.slug, member, 15);
  await addProjectMembers(api, owner.token, seed.project.id, [{ member_id: member.id, role: 15 }]);
  return { ...seed, owner, member };
}
type MemberProject = Awaited<ReturnType<typeof memberProject>>;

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
  if (host === "peek") await page.locator(`#issue-${issue.id}`).click();
  /** What the page shows of it, dialogs and toasts aside. */
  const region = page.locator(host === "detail" ? "main main" : "#full-screen-portal");
  const description = region.locator(`[id="editor-container-${issue.id}"] .ProseMirror`);
  await expect(description).toBeVisible();
  await expect(region.getByText("Remark 8", { exact: true })).toBeVisible();
  await settled(page, recorded);
  return { recorded, watch, region, description };
}

/** The reads that follow a change of what hangs on the work item: the work item's own, and its timeline's. */
const readsAfter = (issue: Issue) => ["", "/activities", "/comments"].map((of) => `/api/v0/issues/${issue.id}${of}`);

/** Runs act, and waits until nerve has answered each of reads, which follow it, and page asks nothing more. */
async function readAgain(page: Page, recorded: Recorded, reads: readonly string[], act: () => Promise<void>) {
  await Promise.all([
    ...reads.map((path) =>
      page.waitForResponse(
        (response) => response.request().method() === "GET" && new URL(response.url()).pathname === path
      )
    ),
    act(),
  ]);
  await settled(page, recorded);
}

/** The nearest element around inner that scrolls up and down. */
const scrollerOf = (inner: Locator) =>
  inner.evaluateHandle((element) => {
    let box = element.parentElement;
    while (box && !(/auto|scroll/.test(getComputedStyle(box).overflowY) && box.scrollHeight > box.clientHeight))
      box = box.parentElement;
    if (!box) throw new Error("nothing around it scrolls");
    return box;
  });

/** How far box is scrolled, and how much it holds, once it is at rest: what a scroll brings near is drawn by then. */
const atRest = (box: ElementHandle<Element>) =>
  box.evaluate((element) => {
    const now = () => ({ top: element.scrollTop, left: element.scrollLeft, height: element.scrollHeight });
    const rest = async (before: ReturnType<typeof now>): Promise<ReturnType<typeof now>> => {
      await new Promise((resolve) => {
        requestAnimationFrame(() => requestAnimationFrame(resolve));
      });
      const after = now();
      return JSON.stringify(after) === JSON.stringify(before) ? after : rest(after);
    };
    return rest(now());
  });

/**
 * Follows region from now on through its every change, where a look made later would miss what came and went: the
 * function returned tells which of kept left the page, though the like of it was drawn at once, and what was shown of a
 * read: a skeleton, a spinner, or the words of one.
 */
async function follow(region: Locator, kept: Record<string, ElementHandle<Element>>): Promise<() => Promise<string[]>> {
  const record = await region.evaluateHandle((root, elements) => {
    const seen = new Set<string>();
    const look = (node: Node) => {
      for (const words of ["Loading", "Reading files…"]) if (node.textContent?.includes(words)) seen.add(`"${words}"`);
      if (!(node instanceof Element)) return;
      for (const [name, marks] of [
        ["a skeleton", ".animate-pulse"],
        ["a spinner", ".animate-spin"],
      ] as const)
        if (node.matches(marks) || node.querySelector(marks)) seen.add(name);
    };
    const tell = () => {
      for (const [name, element] of Object.entries(elements)) if (!element.isConnected) seen.add(`another ${name}`);
      return [...seen];
    };
    new MutationObserver((mutations) => {
      for (const { addedNodes, target, type } of mutations)
        if (type === "characterData") look(target);
        else addedNodes.forEach(look);
      tell();
    }).observe(root, { subtree: true, childList: true, characterData: true });
    return tell;
  }, kept);
  return () => record.evaluate((tell) => tell());
}

for (const host of ["detail", "peek"] as const)
  test(`C12 (read again): an emoji, a subscription, a link, a file, a relation and a comment leave the ${host} of a long work item as far down as it was read, its description in the same editor, with nothing shown of the reads after them`, async ({
    api,
    page,
  }, info) => {
    test.setTimeout(60_000);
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
      await stays(button("👍 1"), reads, async () => {
        await button("👍 1").press("Enter");
        await expect(button("👍 2")).toBeVisible();
      });
      await expect(button("👍 2")).toBeFocused();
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
      });

      // A comment, from the body's end. It comes in above the composer, which goes down by its height at most, and in
      // which the user can go on.
      const composer = region.locator(`[id^="editor-container-add_comment_${issue.id}_"] [contenteditable="true"]`);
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
        await expect(region.locator(`[id="comment-${id}"]`)).toContainText("Read to its end");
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

/** Has the member's page list the project by state in layout, in the order its work items were made. */
async function listByState(api: Api, seed: MemberProject, layout: "list" | "kanban") {
  const { display_filters } = await readProjectPreferences(api, seed.member.token, seed.project.id);
  await saveListPreferences(api, seed, {
    filters: {},
    display_filters: {
      ...display_filters,
      layout,
      group_by: "state_id",
      sub_group_by: null,
      order_by: "sort_order",
      sub_issue: false,
      show_empty_groups: true,
    },
  });
}

/** Has group, of the list or the board, show the work items of its next page too, which its button asks for. */
async function readOn(page: Page, group: Locator, ids: readonly string[]) {
  // By the keyboard, as the group's quick add may lie over the button.
  await group.getByRole("button", { name: "Load more" }).focus();
  await page.keyboard.press("Enter");
  await expectListOrder(group, ids);
}

/** In the peek, opened from trigger and then closed, the member adds an emoji to the owner's. */
async function reactInPeek(page: Page, recorded: Recorded, issue: Issue, trigger: Locator) {
  const peek = page.locator("#full-screen-portal");
  await trigger.getByText(issue.name, { exact: true }).click();
  await expect(peek.getByRole("button", { name: "👍 1", exact: true })).toBeVisible();
  await settled(page, recorded);
  await readAgain(page, recorded, readsAfter(issue), async () => {
    await peek.getByRole("button", { name: "👍 1", exact: true }).press("Enter");
    await expect(peek.getByRole("button", { name: "👍 2", exact: true })).toBeVisible();
  });
  await peek.getByRole("button", { name: "Close the peek view", exact: true }).press("Enter");
  await expect(trigger).toBeFocused();
}

test("C12 (read again): a list read on to its second page and scrolled to its middle, a row's sub-work items open, stays the same list in the same place as that row's work item is given an emoji in the peek, and is not read again", async ({
  api,
  page,
}, info) => {
  const seed = await memberProject(api, info);
  const { owner, project, states } = seed;
  const rows = await inTurn(55, (n) =>
    createIssue(api, owner.token, project.id, { name: `Row ${n}`, state_id: states.Todo })
  );
  const ids = rows.map(({ id }) => id);
  const middle = rows[27]!;
  const parts = await inTurn(2, (n) =>
    createIssue(api, owner.token, project.id, { name: `Part ${n}`, parent_id: middle.id })
  );
  await createIssueReaction(api, owner.token, middle.id);
  await listByState(api, seed, "list");
  const recorded = recordApi(page);
  const { watch, queries } = await openIssueList(page, seed);
  const todo = listGroup(page, "Todo");
  await expectListOrder(todo, ids.slice(0, 50));
  await readOn(page, todo, ids);
  const row = todo.locator(`[id^="issue_${middle.id}_"]`);
  await row.evaluate((element) => element.scrollIntoView({ block: "center" }));
  await row.getByRole("button", { name: "Sub-work items", exact: true }).click();
  const shown = ids.toSpliced(ids.indexOf(middle.id) + 1, 0, ...parts.map(({ id }) => id));
  await expectListOrder(todo, shown);
  await settled(page, recorded);

  const list = await scrollerOf(row);
  const before = await atRest(list);
  expect(before.top, "how far the list is scrolled down").toBeGreaterThan(0);
  const changed = await follow(page.locator("main main"), { list, row: (await row.elementHandle())! });
  const read = queries.length;
  await reactInPeek(page, recorded, middle, page.locator(`#issue-${middle.id}`));
  expect(await atRest(list)).toEqual(before);
  await expectListOrder(todo, shown);
  expect(await changed()).toEqual([]);
  expect(queries).toHaveLength(read);
  await expectListPageQuiet(page, watch);
});

test("C12 (read again): a board scrolled to its last column, which is read on to its second page and scrolled to its middle, stays the same board in the same place as a card's work item is given an emoji in the peek, and is not read again", async ({
  api,
  page,
}, info) => {
  const seed = await memberProject(api, info);
  const { owner, project, states } = seed;
  const cards = await inTurn(35, (n) =>
    createIssue(api, owner.token, project.id, { name: `Card ${n}`, state_id: states.Cancelled })
  );
  const ids = cards.map(({ id }) => id);
  const middle = cards[17]!;
  await createIssueReaction(api, owner.token, middle.id);
  await listByState(api, seed, "kanban");
  const recorded = recordApi(page);
  const { watch, queries } = await openIssueList(page, seed);
  const cancelled = page.locator(`[id^="${states.Cancelled}__"]`);
  await expectListOrder(cancelled, ids.slice(0, 30));
  await readOn(page, cancelled, ids);
  const card = cancelled.locator(`[id^="issue_${middle.id}_"]`);
  await card.evaluate((element) => element.scrollIntoView({ block: "center", inline: "center" }));
  await settled(page, recorded);

  const [column, board] = [await scrollerOf(card), (await page.locator(".horizontal-scrollbar").elementHandle())!];
  const before = [await atRest(column), await atRest(board)];
  expect(before[0]!.top, "how far the column is scrolled down").toBeGreaterThan(0);
  expect(before[1]!.left, "how far the board is scrolled to its end").toBeGreaterThan(0);
  const changed = await follow(page.locator("main main"), { board, column, card: (await card.elementHandle())! });
  const read = queries.length;
  await reactInPeek(page, recorded, middle, card);
  expect([await atRest(column), await atRest(board)]).toEqual(before);
  await expectListOrder(cancelled, ids);
  expect(await changed()).toEqual([]);
  expect(queries).toHaveLength(read);
  await expectListPageQuiet(page, watch);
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
    await region.getByRole("button", { name: "👍 1", exact: true }).press("Enter");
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
    if (host === "peek") await expect(page.locator(`#issue-${issue.id}`)).toHaveCount(0);
    const failures = watch.apiFailures;
    expect(new Set(failures)).toEqual(new Set(readsAfter(issue).map((path) => `404 GET ${path}`)));
    const errors = failedLoads(browserName, ...failures.map(() => 404));
    await expectListPageQuiet(page, watch, { failures, errors });
  });
