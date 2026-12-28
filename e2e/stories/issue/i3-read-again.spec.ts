/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
// The list or the board stays as the user has read it: as far on, and scrolled as far, while a work item of it is read
// again, while it is read again itself for one that has moved, and as the user comes back to it from another page.
import type { Locator, Page } from "@playwright/test";

import { moveWithinApp } from "../../fixtures/addresses";
import { failedLoads } from "../../fixtures/browser";
import {
  addProjectMembers,
  createProject,
  projectMembershipOf,
  projectMemberWrites,
  readProjectPreferences,
  type Api,
} from "../../fixtures/api";
import { createIssueReaction } from "../../fixtures/comments";
import {
  expectListOrder,
  expectListPageQuiet,
  openIssueList,
  saveListPreferences,
} from "../../fixtures/issue-list-page";
import { createIssue, updateIssue, type Issue } from "../../fixtures/issues";
import { issueBlock, issueLink, issueRow, listGroup } from "../../fixtures/locators/issue-list";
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
  type Recorded,
} from "../../fixtures/read-again";
import { busyOnce, holdAnswer, readsSettled, recordApi } from "../../fixtures/requests";
import { expect, test } from "../../fixtures/test";
import { pageMain } from "../../fixtures/view-pages";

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

/**
 * Has group, of the list or the board, show the work items of its next page too, which its button asks for: the focus
 * goes from it to the first that came.
 */
async function readOn(page: Page, group: Locator, ids: readonly string[]) {
  const held = await group.locator('[id^="issue_"]').count();
  // By the keyboard, as the group's quick add may lie over the button.
  await group.getByRole("button", { name: "Load more" }).focus();
  await page.keyboard.press("Enter");
  await expectListOrder(group, ids);
  await expect(issueLink(group, ids[held]!)).toBeFocused();
}

/** In the peek, opened from the work item's link and then closed, the member adds an emoji to the owner's. */
async function reactInPeek(page: Page, recorded: Recorded, issue: Issue) {
  const peek = peekView(page);
  const link = issueLink(page, issue.id);
  await link.click();
  await expect(peek.getByRole("button", { name: "👍\uFE0F 1", exact: true })).toBeVisible();
  await readsSettled(recorded);
  await readAgain(page, recorded, readsAfter(issue), async () => {
    await peek.getByRole("button", { name: "👍\uFE0F 1", exact: true }).press("Enter");
    await expect(peek.getByRole("button", { name: "👍\uFE0F 2", exact: true })).toBeVisible();
  });
  await closePeekButton(peek).press("Enter");
  await expect(link).toBeFocused();
}

// A list read on to its second page, which fails at first, and scrolled to its middle, a row's sub-work items open,
// stays the same list in the same place as that row's work item is given an emoji in the peek, and is not read again.
// The line that says the page failed stays in sight however far what is under it is scrolled.
test("C12 (read again): a list scrolled into its second page stays as it is when a work item is given an emoji in the peek", async ({
  api,
  browserName,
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
  const failed = await busyOnce(page, `/api/v0/projects/${project.id}/issues`);
  await todo.getByRole("button", { name: "Load more" }).press("Enter");
  const line = page.getByRole("alert");
  await expect(line).toContainText("may be incomplete or out of date");
  await line.evaluate((element) => {
    for (let around = element.parentElement; around; around = around.parentElement)
      around.scrollTop = around.scrollHeight;
  });
  await expect(line).toBeInViewport({ ratio: 1 });
  await readOn(page, todo, ids);
  await expect(line).toHaveCount(0);
  const row = issueBlock(todo, middle.id);
  await row.evaluate((element) => element.scrollIntoView({ block: "center" }));
  await row.getByRole("button", { name: "Sub-work items", exact: true }).click();
  const shown = ids.toSpliced(ids.indexOf(middle.id) + 1, 0, ...parts.map(({ id }) => id));
  await expectListOrder(todo, shown);
  await readsSettled(recorded);

  const list = await scrollerOf(row);
  const before = await atRest(list);
  expect(before.top, "how far the list is scrolled down").toBeGreaterThan(0);
  const changed = await follow(page.locator("main"), { list, row: (await row.elementHandle())! });
  const read = queries.length;
  await reactInPeek(page, recorded, middle);
  expect(await atRest(list)).toEqual(before);
  await expectListOrder(todo, shown);
  expect(await changed()).toEqual([]);
  expect(queries).toHaveLength(read);
  await expectListPageQuiet(page, watch, { failures: [failed], errors: failedLoads(browserName, 503) });
});

// A board scrolled to its last column, which is read on to its second page and scrolled to its middle, stays the same
// board in the same place as a card's work item is given an emoji in the peek, and is not read again.
test("C12 (read again): a board scrolled to its last column stays as it is when a work item is given an emoji in the peek", async ({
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
  const card = issueBlock(cancelled, middle.id);
  await card.evaluate((element) => element.scrollIntoView({ block: "center", inline: "center" }));
  await readsSettled(recorded);

  const [column, board] = [await scrollerOf(card), (await page.locator(".horizontal-scrollbar").elementHandle())!];
  const before = [await atRest(column), await atRest(board)];
  expect(before[0]!.top, "how far the column is scrolled down").toBeGreaterThan(0);
  expect(before[1]!.left, "how far the board is scrolled to its end").toBeGreaterThan(0);
  const changed = await follow(page.locator("main"), { board, column, card: (await card.elementHandle())! });
  const read = queries.length;
  await reactInPeek(page, recorded, middle);
  expect([await atRest(column), await atRest(board)]).toEqual(before);
  await expectListOrder(cancelled, ids);
  expect(await changed()).toEqual([]);
  expect(queries).toHaveLength(read);
  await expectListPageQuiet(page, watch);
});

/** The list by state, 55 work items of it in Todo, read on to the second page. */
async function longList(api: Api, page: Page, seed: MemberProject) {
  const rows = await inTurn(55, (n) =>
    createIssue(api, seed.owner.token, seed.project.id, { name: `Row ${n}`, state_id: seed.states.Todo })
  );
  const ids = rows.map(({ id }) => id);
  await listByState(api, seed, "list");
  const recorded = recordApi(page);
  const { watch, queries } = await openIssueList(page, seed);
  const todo = listGroup(page, "Todo");
  await expectListOrder(todo, ids.slice(0, 50));
  await readOn(page, todo, ids);
  await readsSettled(recorded);
  return { rows, ids, recorded, watch, queries, todo, reads: `/api/v0/projects/${seed.project.id}/issues` };
}

// A list read on to its second page and scrolled to its middle keeps its rows, in the same place, as one of them is
// found to have moved, while the two groups of the move are read again as far as they had been.
test("C12 (read again): a list scrolled into its second page keeps its rows in place as one of them is found to have moved", async ({
  api,
  page,
}, info) => {
  const seed = await memberProject(api, info);
  const finished = await createIssue(api, seed.owner.token, seed.project.id, {
    name: "Finished before",
    state_id: seed.states.Done,
  });
  const { rows, ids, recorded, watch, queries, todo, reads } = await longList(api, page, seed);
  const moved = rows[27]!;
  const others = ids.filter((id) => id !== moved.id);
  await updateIssue(api, seed.owner.token, moved.id, { state_id: seed.states.Done });
  const above = issueBlock(todo, ids[26]!);
  await above.evaluate((element) => element.scrollIntoView({ block: "center" }));
  await readsSettled(recorded);

  const list = await scrollerOf(above);
  const before = await atRest(list);
  expect(before.top, "how far the list is scrolled down").toBeGreaterThan(0);
  const changed = await follow(page.locator("main"), { list, row: (await above.elementHandle())! });
  const read = queries.length;
  const release = await holdAnswer(page, "GET", reads, 2);
  await issueRow(page, moved.id).click();
  await expect
    .poll(() =>
      queries
        .slice(read)
        .map((query) => query.get("group_key"))
        .toSorted()
    )
    .toEqual([seed.states.Todo, seed.states.Done].toSorted());
  await expectListOrder(todo, ids);
  expect((await atRest(list)).top, "how far it is while they are read").toBe(before.top);
  await release();
  await expectListOrder(listGroup(page, "Done"), [finished.id, moved.id]);
  await readsSettled(recorded);
  await expectListOrder(todo, others);
  expect((await atRest(list)).top, "how far it is after that").toBe(before.top);
  expect(await changed()).toEqual([]);
  expect(queries).toHaveLength(read + 2);
  await expectListPageQuiet(page, watch);
});

test("C12 (read again): a list come back to from another project's is there at once as far as it had been read, is read once meanwhile, and then shows what others have changed since", async ({
  api,
  page,
}, info) => {
  const seed = await memberProject(api, info);
  const { owner, member, slug, states } = seed;
  const other = await createProject(api, owner.token, slug, { name: "Other", identifier: "OTHER" });
  await addProjectMembers(api, owner.token, other.id, [{ member_id: member.id, role: 15 }]);
  const between = await createIssue(api, owner.token, other.id, { name: "Of the other project" });
  const { ids, recorded, watch, queries, todo, reads } = await longList(api, page, seed);
  await moveWithinApp(page, `/${slug}/projects/${other.id}/issues`, issueRow(page, between.id));
  await readsSettled(recorded);
  await updateIssue(api, owner.token, ids[0]!, { name: "Row 1, renamed" });
  await updateIssue(api, owner.token, ids[54]!, { state_id: states.Done });

  const read = queries.length;
  const release = await holdAnswer(page, "GET", reads);
  const reading = page.getByRole("progressbar", { name: "Loading", exact: true });
  const first = issueRow(page, ids[0]!);
  await moveWithinApp(page, seed.path, first);
  await expect(reading).toHaveCount(1);
  await expectListOrder(todo, ids);
  await expect(first).toContainText("Row 1");
  await expect(first).not.toContainText("renamed");
  await release();
  await expect(first).toContainText("Row 1, renamed");
  await expectListOrder(todo, ids.slice(0, 54));
  await expectListOrder(listGroup(page, "Done"), [ids[54]!]);
  await readsSettled(recorded);
  await expect(reading).toHaveCount(0);
  // The first page of every group, and Todo from there on.
  expect(queries.slice(read).map((query) => [query.get("group_key"), query.has("cursor")])).toEqual([
    [null, false],
    [states.Todo, true],
  ]);
  await expectListPageQuiet(page, watch);
});

// Taken out of the project by its owner meanwhile, the member asks for the list's next page: nerve refuses the list,
// which says so in the rows' place, with no retry. Another project's list is read and shown all the same.
test("C12 (read again): a list that nerve refuses once the member is taken out of its project says so, and another project's is still its own", async ({
  api,
  page,
  browserName,
}, info) => {
  const seed = await memberProject(api, info);
  const { owner, member, slug, project, states } = seed;
  const other = await createProject(api, owner.token, slug, { name: "Other", identifier: "OTHER" });
  await addProjectMembers(api, owner.token, other.id, [{ member_id: member.id, role: 15 }]);
  const its = await createIssue(api, owner.token, other.id, { name: "Of the other project" });
  const rows = await inTurn(51, (n) =>
    createIssue(api, owner.token, project.id, { name: `Row ${n}`, state_id: states.Todo })
  );
  await listByState(api, seed, "list");
  const { watch } = await openIssueList(page, seed);
  const todo = listGroup(page, "Todo");
  await expectListOrder(
    todo,
    rows.slice(0, 50).map(({ id }) => id)
  );
  const membership = await projectMembershipOf(api, owner.token, project.id, member.id);
  expect(await projectMemberWrites(api, project.id).remove(owner.token, membership)).toEqual({ status: 204 });
  await todo.getByRole("button", { name: "Load more" }).press("Enter");
  const refused = pageMain(page).getByRole("alert");
  await expect(refused).toHaveText("The project does not exist, or you cannot see it.");
  await expect(refused.getByRole("button")).toHaveCount(0);
  await moveWithinApp(page, `/${slug}/projects/${other.id}/issues`, issueRow(page, its.id));
  await expectListPageQuiet(page, watch, {
    failures: [`404 GET /api/v0/projects/${project.id}/issues`],
    errors: failedLoads(browserName, 404),
  });
});
