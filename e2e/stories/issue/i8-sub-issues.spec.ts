import { expectArrival } from "../../fixtures/addresses";
import {
  addProjectMembers,
  amidAnotherWorkspace,
  createProject,
  createWorkspace,
  inviteAndAccept,
  readProjectPreferences,
  slugFor,
} from "../../fixtures/api";
import {
  archivedRow,
  byId,
  createdFor,
  expectIssueArchival,
  expectIssueCreated,
  expectIssueUpdated,
  itemRef,
  madeBy,
  parentRow,
} from "../../fixtures/assert/issue";
import { storedRows } from "../../fixtures/assert/stored";
import {
  createIssue,
  issueArchived,
  issueRead,
  issueUpdated,
  subIssuesAdded,
  updateIssue,
  type Issue,
} from "../../fixtures/issues";
import { addCondition, displayPanel } from "../../fixtures/issue-filters-page";
import { deleteButton, saveButton } from "../../fixtures/locators/controls";
import { descriptionEditor, descriptionOf, issueTitle } from "../../fixtures/locators/issue-detail";
import { dialogDescription, newIssueDialog, titleField } from "../../fixtures/locators/issue-dialog";
import { issueLink, issueRow } from "../../fixtures/locators/issue-list";
import { closePeekButton, peekView } from "../../fixtures/locators/issue-peek";
import { groupByToggle } from "../../fixtures/locators/list-controls";
import { chooseByKeyboard } from "../../fixtures/menus";
import { newAccount } from "../../fixtures/people";
import { answerTo, sentHeld } from "../../fixtures/requests";
import { stateIds } from "../../fixtures/states";
import { expect, test } from "../../fixtures/test";
import {
  issueListProject,
  expectListPageQuiet,
  openIssueList,
  saveListPreferences,
} from "../../fixtures/issue-list-page";
import { expandBelowDescription, openIssueDetail } from "../../fixtures/issue-detail-page";

for (const layout of ["list", "spreadsheet"] as const) {
  test(`I8 (page): ${layout} child count opens the exact native parent detail by click and keyboard without a fragment`, async ({
    api,
    page,
  }, info) => {
    const seed = await issueListProject(api, info);
    const parent = await createIssue(api, seed.member.token, seed.project.id, { name: "Counted parent" });
    const first = await createIssue(api, seed.member.token, seed.project.id, {
      name: "Counted first child",
      parent_id: parent.id,
    });
    const second = await createIssue(api, seed.member.token, seed.project.id, {
      name: "Counted second child",
      parent_id: parent.id,
    });
    await createIssue(api, seed.member.token, seed.project.id, { name: "Unrelated work item" });
    const preferences = await readProjectPreferences(api, seed.member.token, seed.project.id);
    await saveListPreferences(api, seed, {
      filters: {},
      display_filters: { ...preferences.display_filters, layout, sub_issue: false },
      display_properties: { ...preferences.display_properties, sub_issue_count: true },
    });
    const { watch } = await openIssueList(page, seed);
    const count = page.getByRole("link", {
      name: layout === "list" ? "Sub-work items: 2" : "2 sub-work items",
      exact: true,
    });
    const address = `/${seed.slug}/browse/WEB-${parent.sequence_id}`;
    for (const method of ["click", "keyboard"] as const) {
      await expect(count).toBeVisible();
      await expect(count).toHaveAttribute("href", address);
      if (method === "click") await count.click();
      else {
        await count.focus();
        await expect(count).toBeFocused();
        await page.keyboard.press("Enter");
      }
      await expectArrival(page, address);
      await expect(issueTitle(page)).toHaveValue(parent.name);
      await expect(issueRow(page, first.id)).toContainText(first.name);
      await expect(issueRow(page, second.id)).toContainText(second.name);
      await expect(page.getByRole("dialog")).toHaveCount(0);
      await page.goBack();
      await expectArrival(page, seed.path);
    }
    await expectListPageQuiet(page, watch);
  });
}

for (const layout of ["list", "spreadsheet"] as const) {
  test(`I8 (page): the rows of a ${layout} open under one another to the third level, where the next opens the peek, and follow what is renamed, deleted, moved, sorted, filtered and grouped`, async ({
    api,
    page,
  }, info) => {
    const seed = await issueListProject(api, info);
    const make = (name: string, parent?: { id: string }) =>
      createIssue(api, seed.member.token, seed.project.id, { name, parent_id: parent?.id, state_id: seed.states.Todo });
    const first = await make("First level");
    const second = await make("Second level", first);
    const third = await make("Third level", second);
    const gone = await make("Beside the third", second);
    const fourth = await make("Fourth level", third);
    await make("Fifth level", fourth);
    const preferences = await readProjectPreferences(api, seed.member.token, seed.project.id);
    await saveListPreferences(api, seed, {
      filters: {},
      display_filters: { ...preferences.display_filters, layout, sub_issue: false, order_by: "sort_order" },
    });
    const { watch } = await openIssueList(page, seed);
    // The list's rows: an open peek has some of its own, of what is under its work item.
    const names = page.locator("[data-issue-id]:not(#full-screen-portal *) a[data-row-link]");
    const open = (issue: { id: string }) =>
      issueRow(page, issue.id)
        .getByRole("button", { name: /^Sub-work items/, expanded: false })
        .click();
    await expect(names).toHaveText(["First level"]);
    await open(first);
    await expect(names).toHaveText(["First level", "Second level"]);
    await open(second);
    await expect(names).toHaveText(["First level", "Second level", "Third level", "Beside the third"]);
    await open(third);
    await expect(names).toHaveText(["First level", "Second level", "Third level", "Fourth level", "Beside the third"]);
    await open(fourth);
    const peek = peekView(page);
    await expect(issueTitle(peek)).toHaveValue("Fourth level");
    await closePeekButton(peek).click();
    await expect(closePeekButton(peek)).toHaveCount(0);

    await issueRow(page, gone.id).getByRole("button", { name: "Options: Beside the third", exact: true }).click();
    await page.getByRole("menuitem", { name: "Delete", exact: true }).click();
    await deleteButton(page.getByRole("dialog")).click();
    const shown = ["First level", "Second level", "Third level", "Fourth level"];
    await expect(names).toHaveText(shown);

    // The rows go as the list is read in another order or by another filter, and come back open.
    const display = await displayPanel(page);
    const order = display.getByRole("button", { name: "Order by", exact: true }).locator("../..");
    await order.getByRole("button", { name: "Last created", exact: true }).click();
    await page.keyboard.press("Escape");
    await expect(names).toHaveText(shown);
    await addCondition(page, "Priority");
    await page.getByRole("option", { name: "None", exact: true }).click();
    await page.keyboard.press("Escape");
    await expect(names).toHaveText(shown);
    if (layout === "list") {
      const groups = groupByToggle(await displayPanel(page)).locator("../..");
      await groups.getByRole("button", { name: "Priority", exact: true }).click();
      await page.keyboard.press("Escape");
      // In a group of its own now, the row begins closed; what is under it is as it was left.
      await expect(names).toHaveText(["First level"]);
      await open(first);
      await open(second);
      await open(third);
      await expect(names).toHaveText(shown);
    }

    await issueLink(page, third.id).click();
    await issueTitle(peek).fill("Third, renamed");
    await expect(names).toHaveText(["First level", "Second level", "Third, renamed", "Fourth level"]);
    const parent = peek.getByRole("button", { name: "Add parent work item", exact: true }).locator("..");
    await parent.getByRole("button", { name: "Remove", exact: true }).click();
    // Nothing is under the second any more: the third is a row of the list's own.
    await expect(names).toHaveText(["Third, renamed", "First level", "Second level"]);
    await expect(issueRow(page, second.id).getByRole("button", { name: /^Sub-work items/ })).toHaveCount(0);
    await expectListPageQuiet(page, watch);
  });
}

test("I8 (page): native searches add two existing children and create one; progress is confirmed, descendants cannot be parents, and moving and removing a parent update counts and activity", async ({
  api,
  db,
  page,
}, info) => {
  const seed = await issueListProject(api, info);
  const top = await createIssue(api, seed.member.token, seed.project.id, { name: "Release plan" });
  const first = await createIssue(api, seed.member.token, seed.project.id, { name: "Write notes" });
  const done = await createIssue(api, seed.member.token, seed.project.id, {
    name: "Done build",
    state_id: seed.states.Done,
  });
  const alternate = await createIssue(api, seed.member.token, seed.project.id, { name: "Next release" });
  const child = await createIssue(api, seed.member.token, seed.project.id, {
    name: "Nested child",
    parent_id: first.id,
  });
  await createIssue(api, seed.member.token, seed.project.id, { name: "Nested grandchild", parent_id: child.id });
  const watch = await openIssueDetail(page, seed, top);
  // The section of the sub-work items, once there is one, has a second beside its name.
  const add = page.getByRole("button", { name: "Add sub-work item", exact: true }).first();
  // Opening the actual widget's menu is also a keyboard-accessible, named entry.
  await add.click();
  const searchPath = `/api/v0/workspaces/${seed.slug}/issue-search`;
  const search = await answerTo(page, "GET", searchPath, () =>
    page.getByRole("menuitem", { name: "Add existing", exact: true }).click()
  );
  expect(Object.fromEntries(new URL(search.url()).searchParams)).toEqual({
    project_id: seed.project.id,
    for: "sub_issue",
    issue_id: top.id,
  });
  const existing = page.getByRole("dialog", { name: "Add existing work item", exact: true });
  await existing.getByRole("option").filter({ hasText: "Write notes" }).click();
  await existing.getByRole("option").filter({ hasText: "Done build" }).click();
  const held = await sentHeld(page, "POST", `/api/v0/issues/${top.id}/sub-issues`, () =>
    existing.getByRole("button", { name: "Add selected work items", exact: true }).click()
  );
  try {
    expect(held.body).toEqual({ sub_issue_ids: [first.id, done.id] });
    await expect
      .poll(() => storedRows(db, "issues", { parent_id: top.id }, "id"))
      .toEqual([first, done].toSorted(byId).map(({ id }) => ({ id })));
    await expect(existing).toHaveCount(1);
    await expect(issueRow(page, first.id)).toHaveCount(0);
  } finally {
    expect((await held.release()).status()).toBe(200);
  }
  await expect(existing).toHaveCount(0);
  await expect(issueRow(page, first.id)).toBeVisible();
  await expect(issueRow(page, done.id)).toBeVisible();
  // Their section, which counts them, opened for them; a row that has some of its own has a button of the same words.
  const section = page.getByRole("button", { name: /^Sub-work items .*Done$/ });
  await expect(section).toHaveAttribute("aria-expanded", "true");
  await expandBelowDescription(descriptionEditor(page, top.id), section);
  await expect(page.getByText("1/2 Done", { exact: true })).toBeVisible();
  const topRef = itemRef("WEB", top);
  await expectIssueUpdated(db, first.id, {
    ...madeBy(seed.member.email, first.name),
    parent: top.name,
    by: seed.member.email,
    activity: [...createdFor(), parentRow(null, topRef)],
    wrote: 1,
  });

  await add.click();
  await page.getByRole("menuitem", { name: "Create new", exact: true }).click();
  const form = newIssueDialog(page);
  await titleField(form).fill("Draft notice");
  // The description's editor mounts late and moves Save down, and a save before it is refused: wait (M8 P4 spec 2.10).
  await expect(dialogDescription(form)).toBeVisible();
  const created = await answerTo(page, "POST", `/api/v0/projects/${seed.project.id}/issues`, () =>
    saveButton(form).click()
  );
  expect(created.status()).toBe(201);
  const createdRow = (
    await storedRows(
      db,
      "issues",
      { project_id: seed.project.id, name: "Draft notice" },
      "id",
      "sequence_id",
      "sort_order"
    )
  )[0]!;
  await expect(form).toHaveCount(0);
  await expect(issueRow(page, createdRow.id)).toBeVisible();
  await expect(page.getByText("1/3 Done", { exact: true })).toBeVisible();
  await expectIssueCreated(db, createdRow.id, {
    ...madeBy(seed.member.email, "Draft notice"),
    sequence_id: Number(createdRow.sequence_id),
    sort_order: createdRow.sort_order,
    parent: top.name,
    by: seed.member.email,
    activity: createdFor(),
  });

  // Follow the child's own native address; the picker must exclude it and every level below it.
  const childHref = await issueLink(page, first.id).getAttribute("href");
  expect(childHref).toBe(`/${seed.slug}/browse/WEB-${first.sequence_id}`);
  await page.goto(childHref!);
  const changeParent = page.getByRole("button", { name: "Add parent work item", exact: true });
  const parentSearch = await answerTo(page, "GET", searchPath, () => changeParent.click());
  expect(Object.fromEntries(new URL(parentSearch.url()).searchParams)).toEqual({
    project_id: seed.project.id,
    for: "parent",
    issue_id: first.id,
  });
  const picker = page.getByRole("dialog", { name: "Add parent work item", exact: true });
  await expect(picker.getByRole("option").filter({ hasText: alternate.name })).toBeVisible();
  await Promise.all(
    [first.name, top.name, "Nested child", "Nested grandchild"].map((excluded) =>
      expect(picker.getByRole("option").filter({ hasText: excluded })).toHaveCount(0)
    )
  );
  const moved = await sentHeld(page, "PATCH", `/api/v0/issues/${first.id}`, () =>
    picker.getByRole("option").filter({ hasText: alternate.name }).click()
  );
  try {
    expect(moved.body).toEqual({ parent_id: alternate.id });
    await expect
      .poll(() => storedRows(db, "issues", { id: first.id }, "parent_id"))
      .toEqual([{ parent_id: alternate.id }]);
    await expect(picker).toHaveCount(1);
    await page.keyboard.press("Escape");
    await expect(picker).toHaveCount(1);
  } finally {
    expect((await moved.release()).status()).toBe(200);
  }
  await expect(picker).toHaveCount(0);
  const parentControl = changeParent.locator("..");
  await expect(parentControl.getByRole("link")).toHaveAttribute(
    "href",
    `/${seed.slug}/browse/WEB-${alternate.sequence_id}`
  );
  const movedActivity = [...createdFor(), parentRow(null, topRef), parentRow(topRef, itemRef("WEB", alternate))];
  await expectIssueUpdated(db, first.id, {
    ...madeBy(seed.member.email, first.name),
    parent: alternate.name,
    by: seed.member.email,
    activity: movedActivity,
    wrote: 1,
  });
  expect(await issueRead(api, seed.member.token, top.id)).toMatchObject({ issue: { sub_issues_count: 2 } });
  expect(await issueRead(api, seed.member.token, alternate.id)).toMatchObject({ issue: { sub_issues_count: 1 } });
  expect(
    (
      await answerTo(page, "PATCH", `/api/v0/issues/${first.id}`, () =>
        parentControl.getByRole("button", { name: "Remove", exact: true }).click()
      )
    ).status()
  ).toBe(200);
  await expect(parentControl.getByRole("link")).toHaveCount(0);
  await expectIssueUpdated(db, first.id, {
    ...madeBy(seed.member.email, first.name),
    parent: null,
    by: seed.member.email,
    activity: [...movedActivity, parentRow(itemRef("WEB", alternate), null)],
    wrote: 1,
  });
  expect(await issueRead(api, seed.member.token, alternate.id)).toMatchObject({ issue: { sub_issues_count: 0 } });
  await expectListPageQuiet(page, watch);
});

// I8, the work items under a work item (M4 design 2, 3.9, 3.13): the API version, with P3's assertions (work items
// put under one, one created under it, moved under another and from under any, each move a row of the moved work
// item's activity, the count of the work items directly under one, a work item above refused under one below it, an
// archived work item taking none). The page version is P14's.

// A member puts two work items under one, named out of their ids' order: they answer in id order, each moved with a
// row of its activity, hers; put under it again, nothing is written; one she creates under it has no row of its
// parent; another member moves one under another work item by changing it, and puts one under that other, each row's
// old value the work item it was under; she takes one from under any; each work item counts those directly under it; a
// work item is refused under one below it, either way (422), and an archived one takes none (409) nor becomes a parent
// (422), writing nothing.
test("I8 (API): a member puts work items under one, orders them and takes them out", async ({ api, db }, testInfo) => {
  const admin = await newAccount(api, testInfo, "admin");
  const slug = slugFor(testInfo);
  await createWorkspace(api, admin.token, { name: "Acme", slug });
  // ann and bob, Web's members, each a member of Acme.
  const [ann, bob] = await Promise.all(["ann", "bob"].map((label) => newAccount(api, testInfo, label)));
  if (!ann || !bob) {
    throw new Error("the accounts were not registered");
  }
  await Promise.all([ann, bob].map((who) => inviteAndAccept(api, admin.token, slug, who, 15)));
  const web = await amidAnotherWorkspace(api, admin.token, testInfo, () =>
    createProject(api, admin.token, slug, { name: "Web", identifier: "WEB" })
  );
  await addProjectMembers(api, admin.token, web.id, [
    { member_id: ann.id, role: 15 },
    { member_id: bob.id, role: 15 },
  ]);
  const { Done: done } = await stateIds(api, ann.token, web.id);
  if (!done) {
    throw new Error("Web's states hold no Done");
  }
  // ann's Plan the release, Write the notes and Tag the build, in Backlog, and Ship it, in Done.
  const plan = await createIssue(api, ann.token, web.id, { name: "Plan the release" });
  const notes = await createIssue(api, ann.token, web.id, { name: "Write the notes" });
  const tag = await createIssue(api, ann.token, web.id, { name: "Tag the build" });
  const ship = await createIssue(api, ann.token, web.id, { name: "Ship it", state_id: done });
  const [planRef, shipRef] = [itemRef("WEB", plan), itemRef("WEB", ship)];
  const counted = async (issueId: string, count: number) =>
    expect(await issueRead(api, ann.token, issueId)).toMatchObject({ status: 200, issue: { sub_issues_count: count } });

  const notesUnder =
    await test.step("ann puts Tag the build and Write the notes under Plan the release, named out of their ids' order", async () => {
      // They answer in id order, under it; each has one row more, hers, from under none to under Plan the release.
      expect(await subIssuesAdded(api, ann.token, plan.id, [tag.id, notes.id].toSorted().toReversed())).toMatchObject({
        status: 200,
        issues: [notes, tag].toSorted(byId).map(({ id }) => ({ id, parent_id: plan.id })),
      });
      const notesUnder = {
        ...madeBy(ann.email, "Write the notes"),
        parent: "Plan the release",
        by: ann.email,
        activity: [...createdFor(), parentRow(null, planRef)],
        wrote: 1,
      };
      await expectIssueUpdated(db, notes.id, notesUnder);
      await expectIssueUpdated(db, tag.id, { ...notesUnder, name: "Tag the build" });
      await counted(plan.id, 2);
      return notesUnder;
    });
  await test.step("Put under it again, Write the notes does not move: none answered, nothing written", async () => {
    expect(await subIssuesAdded(api, ann.token, plan.id, [notes.id])).toEqual({ status: 200, issues: [] });
    await expectIssueUpdated(db, notes.id, notesUnder);
  });

  const draft =
    await test.step("ann creates Draft the notice under Plan the release: under it, its activity only its creation's row", async () => {
      const draft = await createIssue(api, ann.token, web.id, { name: "Draft the notice", parent_id: plan.id });
      await expectIssueCreated(db, draft.id, {
        ...madeBy(ann.email, "Draft the notice"),
        sequence_id: 5,
        sort_order: draft.sort_order,
        parent: "Plan the release",
        by: ann.email,
        activity: createdFor(),
      });
      await counted(plan.id, 3);
      return draft;
    });

  const draftAlone =
    await test.step("bob moves Write the notes under Ship it by changing it, and puts Tag the build under Ship it", async () => {
      // Each a row of his, from under Plan the release to under Ship it. Tag the build's is the row of a work item
      // put under another, which Plane wrote with the work item moved as the one it was under.
      expect(await updateIssue(api, bob.token, notes.id, { parent_id: ship.id })).toMatchObject({ parent_id: ship.id });
      const notesMoved = {
        ...notesUnder,
        parent: "Ship it",
        by: bob.email,
        activity: [...notesUnder.activity, parentRow(planRef, shipRef)],
      };
      await expectIssueUpdated(db, notes.id, notesMoved);
      expect(await subIssuesAdded(api, bob.token, ship.id, [tag.id])).toMatchObject({
        status: 200,
        issues: [{ id: tag.id, parent_id: ship.id }],
      });
      await expectIssueUpdated(db, tag.id, { ...notesMoved, name: "Tag the build" });
      // ann takes Draft the notice from under any: its row's new value is "".
      await updateIssue(api, ann.token, draft.id, { parent_id: null });
      const draftAlone = {
        ...madeBy(ann.email, "Draft the notice"),
        parent: null,
        by: ann.email,
        activity: [...createdFor(), parentRow(planRef, null)],
        wrote: 1,
      };
      await expectIssueUpdated(db, draft.id, draftAlone);
      await counted(plan.id, 0);
      return draftAlone;
    });

  await test.step("Check the mirrors, ann's, under Write the notes", async () => {
    // Ship it counts the two directly under it, not the one under one of them. It is above Check the mirrors:
    // neither put under it nor made its parent by changing it (422), unchanged.
    const mirrors = await createIssue(api, ann.token, web.id, { name: "Check the mirrors", parent_id: notes.id });
    await counted(ship.id, 2);
    expect(await subIssuesAdded(api, ann.token, mirrors.id, [ship.id])).toEqual({
      status: 422,
      code: "validation_failed",
      errors: [{ field: "sub_issue_ids[0]", code: "not_allowed" }],
    });
    expect(await issueUpdated(api, ann.token, ship.id, { parent_id: mirrors.id })).toEqual({
      status: 422,
      code: "validation_failed",
      errors: [{ field: "parent_id", code: "not_allowed" }],
    });
    await expectIssueArchival(db, ship.id, { archived: false, by: ann.email, activity: createdFor() });
  });

  await test.step("ann archives Ship it", async () => {
    // It takes Draft the notice under it no more (409 issue.archived), nor does changing Draft the notice make it
    // its parent (422); neither writes anything.
    expect((await issueArchived(api, ann.token, ship.id)).status).toBe(200);
    expect(await subIssuesAdded(api, ann.token, ship.id, [draft.id])).toEqual({ status: 409, code: "issue.archived" });
    expect(await issueUpdated(api, ann.token, draft.id, { parent_id: ship.id })).toEqual({
      status: 422,
      code: "validation_failed",
      errors: [{ field: "parent_id", code: "not_allowed" }],
    });
    await expectIssueArchival(db, ship.id, { archived: true, by: ann.email, activity: [...createdFor(), archivedRow] });
    await expectIssueUpdated(db, draft.id, draftAlone);
  });
});

test("C12 (review): a cold sibling menu stays open while the siblings are read and an archived detail offers no parent removal", async ({
  api,
  page,
}, info) => {
  const seed = await issueListProject(api, info);
  const parent = await createIssue(api, seed.member.token, seed.project.id, { name: "Parent facts" });
  const child = await createIssue(api, seed.member.token, seed.project.id, {
    name: "Archived child",
    parent_id: parent.id,
    state_id: seed.states.Done,
  });
  const sibling = await createIssue(api, seed.member.token, seed.project.id, {
    name: "Sibling target",
    parent_id: parent.id,
  });
  expect((await issueArchived(api, seed.member.token, child.id)).status).toBe(200);
  const watch = await openIssueDetail(page, seed, child, child.name);
  const trigger = page.getByRole("button", { name: "Sibling work items", exact: true });
  const held = await sentHeld(page, "GET", `/api/v0/issues/${parent.id}/sub-issues`, () => trigger.click());
  await expect(trigger).toBeVisible();
  await expect(page.getByRole("menu")).toBeVisible();
  await expect(page.getByRole("menuitem", { name: "Remove parent work item", exact: true })).toHaveCount(0);
  expect((await held.release()).status()).toBe(200);
  const target = page.getByRole("menuitem", { name: `WEB-${sibling.sequence_id}`, exact: true });
  await expect(target).toBeVisible();
  await expect(page.getByRole("menuitem", { name: "Remove parent work item", exact: true })).toHaveCount(0);
  const opened = page.waitForEvent("popup");
  await target.click();
  const siblingPage = await opened;
  await expectArrival(siblingPage, `/${seed.slug}/browse/WEB-${sibling.sequence_id}`);
  await expect(issueTitle(siblingPage)).toHaveValue(sibling.name);
  await siblingPage.close();
  expect(await issueRead(api, seed.member.token, child.id)).toMatchObject({ issue: { parent_id: parent.id } });
  await expectListPageQuiet(page, watch);
});

test("I8 (page): with a sub-work item gone from the list, its row's focus is the next row's, else the one before it, else what adds one", async ({
  api,
  page,
}, info) => {
  const seed = await issueListProject(api, info);
  const { token } = seed.member;
  const parent = await createIssue(api, token, seed.project.id, { name: "Parent" });
  const under = (name: string, parentId: string) =>
    createIssue(api, token, seed.project.id, { name, parent_id: parentId });
  // the last made comes first
  const bottom = await under("Bottom", parent.id);
  const middle = await under("Middle", parent.id);
  const top = await under("Top", parent.id);
  const inner = await under("Inside", bottom.id);
  const watch = await openIssueDetail(page, seed, parent);
  await expandBelowDescription(
    descriptionOf(page, parent.id),
    page.getByRole("button", { name: /^Sub-work items .*0\/3 Done$/ })
  );
  const optionsOf = (issue: Issue) => page.getByRole("button", { name: `${issue.name} options`, exact: true });
  await issueRow(page, bottom.id).getByRole("button", { name: "Sub-work items", exact: true }).click();
  await expect(optionsOf(inner)).toBeVisible();
  const ids = page.locator("[data-issue-widgets] [data-issue-id]");
  expect(await ids.evaluateAll((rows) => rows.map((row) => row.getAttribute("data-issue-id")))).toEqual(
    [top, middle, bottom, inner].map(({ id }) => id)
  );

  const remove = async (issue: Issue) => {
    await optionsOf(issue).focus();
    await chooseByKeyboard(page, optionsOf(issue), "Remove parent work item");
    await expect(optionsOf(issue)).toHaveCount(0);
  };
  // first, while nothing has had the focus that it could go back to
  await optionsOf(middle).focus();
  await chooseByKeyboard(page, optionsOf(middle), "Delete work item");
  const confirmation = page.getByRole("dialog", { name: "Delete Work item", exact: true });
  await confirmation.getByRole("button", { name: "Delete", exact: true }).press("Enter");
  await expect(confirmation).toHaveCount(0);
  await expect(optionsOf(middle)).toHaveCount(0);
  await expect(optionsOf(bottom)).toBeFocused();

  // the last one of an expanded row: none comes after it
  await remove(inner);
  await expect(optionsOf(bottom)).toBeFocused();
  await remove(top);
  await expect(optionsOf(bottom)).toBeFocused();
  await remove(bottom);
  await expect(page.getByRole("button", { name: "Add sub-work item", exact: true })).toBeFocused();
  await expectListPageQuiet(page, watch);
});
