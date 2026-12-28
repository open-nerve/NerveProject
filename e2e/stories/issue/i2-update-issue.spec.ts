import type { Locator } from "@playwright/test";
import { c12Evidence } from "../../fixtures/c12-evidence";
import {
  addProjectMembers,
  amidAnotherWorkspace,
  createLabel,
  createProject,
  createWorkspace,
  inviteAndAccept,
  projectMembershipOf,
  projectMemberWrites,
  slugFor,
} from "../../fixtures/api";
import {
  archivedRow,
  assigned,
  byId,
  changed,
  createdFor,
  expectIssueArchival,
  expectIssueCreated,
  expectIssueUpdated,
} from "../../fixtures/assert/issue";
import { shownNameOf } from "../../fixtures/auth";
import { createIssue, issueArchived, issueUpdated, updateIssue, type IssueUpdate } from "../../fixtures/issues";
import { issueTitle } from "../../fixtures/locators/issue-detail";
import { newAccount } from "../../fixtures/people";
import { answerTo, bodiesSentTo } from "../../fixtures/requests";
import { stateIds } from "../../fixtures/states";
import { expect, test } from "../../fixtures/test";
import { inputTextIncludingControls, recordFocuses } from "../../fixtures/browser";
import { openIssueDetail } from "../../fixtures/issue-detail-page";
import { expectListPageQuiet, issueListProject } from "../../fixtures/issue-list-page";
import { openCommands, selectCommand } from "../../fixtures/power-k";

// I2, changing a work item (M4 design 2, 3.7, 3.13): the API version, with P1b's assertions (its name, state,
// priority, assignees and labels, each change's rows of its activity, completed_at, who changed it last and when) and
// P2's (its dates and their rows, the dates held in order once merged, an archived work item not changed). The
// description cases are in i2-description.spec.ts; P14's real detail page version follows.

test("I2 (page): the detail announces title refusals before focus, saves each property through its real control and clears selected collections and dates", async ({
  api,
  db,
  page,
  browserName,
}, info) => {
  const [seed, year] = await Promise.all([issueListProject(api, info), page.evaluate(() => new Date().getFullYear())]);
  const colleague = await newAccount(api, info, "colleague");
  await inviteAndAccept(api, seed.member.token, seed.slug, colleague, 15);
  await addProjectMembers(api, seed.member.token, seed.project.id, [{ member_id: colleague.id, role: 15 }]);
  const bug = await createLabel(api, seed.member.token, seed.project.id, { name: "Bug" });
  const ui = await createLabel(api, seed.member.token, seed.project.id, { name: "UI" });
  const issue = await createIssue(api, seed.member.token, seed.project.id, { name: "Original detail" });
  const path = `/api/v0/issues/${issue.id}`;
  const watch = await openIssueDetail(page, seed, issue);
  const bodies = await bodiesSentTo(page, "PATCH", path);
  const title = issueTitle(page);
  const titleId = await title.getAttribute("id");
  const state = page.getByRole("button", { name: "State: Backlog", exact: true });
  // Ordinary revalidation keeps focus where the person put it. Only a refused save refocuses its field.
  await (
    [
      ["   ", "Title is required"],
      ["x".repeat(256), "Too long"],
    ] as const
  ).reduce(async (previous, [value, description]) => {
    await previous;
    await title.fill(value);
    await state.focus();
    const focuses = await recordFocuses(page);
    await expect(title).toBeFocused();
    expect((await focuses()).at(-1)).toEqual({ id: titleId, invalid: "true", description });
    expect(bodies).toEqual([]);
  }, Promise.resolve());
  const focuses = await recordFocuses(page);
  const refusal = await answerTo(page, "PATCH", path, async () => {
    await inputTextIncludingControls(title, "Invalid\u0000title");
    await state.focus();
  });
  expect(refusal.status()).toBe(422);
  await expect(title).toBeFocused();
  expect((await focuses()).at(-1)).toEqual({
    id: titleId,
    invalid: "true",
    description: "The format is not valid",
  });
  expect(await db.query("SELECT name FROM issues WHERE id=$1", [issue.id])).toEqual([{ name: "Original detail" }]);
  await c12Evidence(page, "B10", "title-server-refusal");

  const patches: IssueUpdate[] = [];
  const change = async (body: IssueUpdate, act: () => Promise<void>) => {
    const previous = bodies.length;
    expect((await answerTo(page, "PATCH", path, act)).status()).toBe(200);
    expect(bodies.slice(previous)).toEqual([body]);
    patches.push(body);
  };
  await change({ name: "Edited detail" }, () => title.fill("Edited detail"));
  await expect(title).not.toHaveAttribute("aria-invalid", "true");
  await state.click();
  await change({ state_id: seed.states.Done }, () => page.getByRole("option", { name: "Done", exact: true }).click());
  await expect(page.getByRole("button", { name: "State: Done", exact: true })).toBeVisible();
  await c12Evidence(page, "B10", "confirmed-title-and-state");
  await page.getByRole("button", { name: "Priority: None", exact: true }).click();
  await change({ priority: "high" }, () => page.getByRole("option", { name: "High", exact: true }).click());
  const members = page.getByText("Assignees", { exact: true }).locator("../..").getByRole("button");
  await members.click();
  await change({ add_assignee_ids: [seed.member.id] }, () => page.getByRole("option", { name: /You$/ }).click());
  await change({ add_assignee_ids: [colleague.id] }, () =>
    page
      .getByRole("option")
      .filter({ hasText: shownNameOf(colleague.email) })
      .click()
  );
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Labels: Edited detail", exact: true }).click();
  await change({ add_label_ids: [bug.id] }, () => page.getByRole("option", { name: "Bug", exact: true }).click());
  await change({ add_label_ids: [ui.id] }, () => page.getByRole("option", { name: "UI", exact: true }).click());
  await page.keyboard.press("Escape");
  await (
    [
      ["Add start date", 10, { start_date: `${year}-11-10` }],
      ["Add due date", 20, { target_date: `${year}-11-20` }],
    ] as const
  ).reduce(async (previous, [label, day, body]) => {
    await previous;
    await page.getByRole("button", { name: label, exact: true }).click();
    const calendar = page.getByRole("dialog", { name: label, exact: true });
    await calendar.getByRole("combobox", { name: "Choose the Year" }).selectOption(String(year));
    await calendar.getByRole("combobox", { name: "Choose the Month" }).selectOption("10");
    await change(body, () =>
      calendar.getByRole("button", { name: new RegExp(`November ${day}(?:th|st|nd|rd), ${year}`) }).click()
    );
  }, Promise.resolve());
  expect(
    await db.query(
      `SELECT i.name, s.name AS state, i.priority, to_char(i.start_date, 'YYYY-MM-DD') AS start_date,
              to_char(i.target_date, 'YYYY-MM-DD') AS target_date, i.completed_at IS NOT NULL AS completed
         FROM issues i JOIN states s ON s.id=i.state_id WHERE i.id=$1`,
      [issue.id]
    )
  ).toEqual([
    {
      name: "Edited detail",
      state: "Done",
      priority: "high",
      start_date: `${year}-11-10`,
      target_date: `${year}-11-20`,
      completed: true,
    },
  ]);
  expect(
    await db.query(
      "SELECT assignee_id::text AS id FROM issue_assignees WHERE issue_id=$1 AND deleted_at IS NULL ORDER BY assignee_id",
      [issue.id]
    )
  ).toEqual([seed.member.id, colleague.id].toSorted().map((id) => ({ id })));
  expect(
    await db.query(
      "SELECT label_id::text AS id FROM issue_labels WHERE issue_id=$1 AND deleted_at IS NULL ORDER BY label_id",
      [issue.id]
    )
  ).toEqual([bug.id, ui.id].toSorted().map((id) => ({ id })));

  await members.click();
  await change({ remove_assignee_ids: [seed.member.id] }, () => page.getByRole("option", { name: /You$/ }).click());
  await change({ remove_assignee_ids: [colleague.id] }, () =>
    page
      .getByRole("option")
      .filter({ hasText: shownNameOf(colleague.email) })
      .click()
  );
  await page.keyboard.press("Escape");
  const labels = page.getByText("Labels", { exact: true }).locator("../..");
  await change({ remove_label_ids: [bug.id] }, () => labels.getByRole("button", { name: "Bug", exact: true }).click());
  await change({ remove_label_ids: [ui.id] }, () => labels.getByRole("button", { name: "UI", exact: true }).click());
  await page.getByRole("button", { name: "Add start date", exact: true }).hover();
  await change({ start_date: null }, () =>
    page.getByRole("button", { name: "Clear date: Add start date", exact: true }).click()
  );
  await page.getByRole("button", { name: "Add due date", exact: true }).hover();
  await change({ target_date: null }, () =>
    page.getByRole("button", { name: "Clear date: Add due date", exact: true }).click()
  );
  expect(
    await db.query(
      `SELECT start_date, target_date,
       (SELECT count(*)::int FROM issue_assignees WHERE issue_id=i.id AND deleted_at IS NULL) AS assignees,
       (SELECT count(*)::int FROM issue_labels WHERE issue_id=i.id AND deleted_at IS NULL) AS labels
     FROM issues i WHERE id=$1`,
      [issue.id]
    )
  ).toEqual([{ start_date: null, target_date: null, assignees: 0, labels: 0 }]);
  expect(bodies).toEqual([{ name: "Invalid\u0000title" }, ...patches]);
  expect(
    await page
      .locator("[tabindex]")
      .evaluateAll((nodes) => nodes.filter((node) => Number(node.getAttribute("tabindex")) > 0).length)
  ).toBe(0);
  await expectListPageQuiet(page, watch, {
    failures: [`422 PATCH ${path}`],
    errors:
      browserName === "chromium" || browserName === "webkit"
        ? ["Failed to load resource: the server responded with a status of 422 (Unprocessable Entity)"]
        : [],
  });
});

/** Where shown stands on the page. */
async function boxOf(shown: Locator) {
  const box = await shown.boundingBox();
  if (!box) throw new Error("not laid out");
  return box;
}

// In a window 390 px wide the detail has its properties once, within it above its activity, with no button that shows
// or hides them, and saves a priority chosen there; widened, they stand beside it.
test("I2 (page): in a window 390 px wide the detail has its properties once, above its activity", async ({
  api,
  db,
  page,
}, info) => {
  const seed = await issueListProject(api, info);
  const issue = await createIssue(api, seed.member.token, seed.project.id, { name: "On a phone" });
  await page.setViewportSize({ width: 390, height: 844 });
  const watch = await openIssueDetail(page, seed, issue);
  const title = issueTitle(page);
  const properties = page.getByText("Properties", { exact: true });
  const activity = page.getByText("Activity", { exact: true });
  await expect(properties).toHaveCount(1);
  await expect(properties).toBeVisible();
  await expect(activity).toBeVisible();
  expect((await boxOf(properties)).x).toBe((await boxOf(activity)).x);
  expect((await boxOf(properties)).y).toBeLessThan((await boxOf(activity)).y);
  await expect(page.getByRole("button", { name: "Toggle details", exact: true })).toHaveCount(0);
  await page.getByRole("button", { name: "Priority: None", exact: true }).click();
  const saved = await answerTo(page, "PATCH", `/api/v0/issues/${issue.id}`, () =>
    page.getByRole("option", { name: "High", exact: true }).click()
  );
  expect(saved.status()).toBe(200);
  expect(await db.query("SELECT priority FROM issues WHERE id=$1", [issue.id])).toEqual([{ priority: "high" }]);

  await page.setViewportSize({ width: 1280, height: 720 });
  await expect(properties).toHaveCount(1);
  await expect(page.getByRole("button", { name: "Priority: High", exact: true })).toBeVisible();
  const text = await boxOf(title);
  expect((await boxOf(properties)).x).toBeGreaterThanOrEqual(text.x + text.width);
  await expectListPageQuiet(page, watch);
});

// Of two assignees who have left the project, a double click takes off the one pressed alone, in the detail's
// assignees and in the command palette's: that one keeps their place in the list, not to be pressed, until it is
// opened again, and the other is on the work item still.
test("I2 (page): assignees who have left the project can be taken off, not put back", async ({
  api,
  db,
  page,
}, info) => {
  const seed = await issueListProject(api, info);
  const { token } = seed.member;
  const [leo, gil] = [await newAccount(api, info, "leo"), await newAccount(api, info, "gil")];
  const both = [leo.id, gil.id];
  await Promise.all([leo, gil].map((who) => inviteAndAccept(api, token, seed.slug, who, 15)));
  await addProjectMembers(
    api,
    token,
    seed.project.id,
    both.map((member_id) => ({ member_id, role: 15 }))
  );
  const picked = await createIssue(api, token, seed.project.id, { name: "In the detail", assignee_ids: both });
  const commanded = await createIssue(api, token, seed.project.id, { name: "In the palette", assignee_ids: both });
  const removals = await Promise.all(
    both.map(async (id) =>
      projectMemberWrites(api, seed.project.id).remove(
        token,
        await projectMembershipOf(api, token, seed.project.id, id)
      )
    )
  );
  expect(removals).toEqual([{ status: 204 }, { status: 204 }]);

  const row = (who: { email: string }) => page.getByRole("option").filter({ hasText: shownNameOf(who.email) });
  /** Double-clicks leo's row in the list open opens, presses there once more once nerve has answered, and opens it again. */
  const takesOffLeoAlone = async (issue: { id: string }, open: () => Promise<void>) => {
    const bodies = await bodiesSentTo(page, "PATCH", `/api/v0/issues/${issue.id}`);
    await open();
    const listed = await page.getByRole("option").allInnerTexts();
    // a hover waits for the list to have come to rest
    await row(leo).hover();
    const at = await boxOf(row(leo));
    const spot = [at.x + at.width / 2, at.y + at.height / 2] as const;
    // greyed as soon as it is pressed, and listed on by whatever opens before nerve's answer
    const answered = await answerTo(page, "PATCH", `/api/v0/issues/${issue.id}`, () => page.mouse.dblclick(...spot));
    await answered.finished();
    await expect(row(leo)).toHaveAttribute("aria-disabled", "true");
    await page.mouse.click(...spot);
    expect(await page.getByRole("option").allInnerTexts()).toEqual(listed);
    await page.keyboard.press("Escape");
    await expect(row(gil)).toHaveCount(0);
    await open();
    await expect(row(leo)).toHaveCount(0);
    // whatever the second press comes to before nerve's answer, it asks for nothing else
    expect(bodies.length).toBeGreaterThan(0);
    expect(bodies.filter((body) => JSON.stringify(body) !== JSON.stringify({ remove_assignee_ids: [leo.id] }))).toEqual(
      []
    );
    expect(
      await db.query("SELECT assignee_id::text AS id FROM issue_assignees WHERE issue_id=$1 AND deleted_at IS NULL", [
        issue.id,
      ])
    ).toEqual([{ id: gil.id }]);
  };
  const watch = await openIssueDetail(page, seed, picked);
  await takesOffLeoAlone(picked, async () => {
    await page.getByText("Assignees", { exact: true }).locator("../..").getByRole("button").click();
    await expect(row(gil)).toHaveAttribute("aria-selected", "true");
  });

  await page.goto(`/${seed.slug}/browse/${seed.project.identifier}-${commanded.sequence_id}`);
  await expect(issueTitle(page)).toBeVisible();
  await takesOffLeoAlone(commanded, async () => {
    await openCommands(page);
    await selectCommand(page, /^Assign to(?! me)/);
    await expect(row(gil)).toBeVisible();
  });
  await expectListPageQuiet(page, watch);
});

test("I2 (API): members change a work item's fields, dates, labels and assignees, each change once in its activity", async ({
  api,
  db,
}, testInfo) => {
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
  const [bug, ui, docs, login] = await Promise.all(
    ["Bug", "UI", "Docs", "Login"].map((name) => createLabel(api, admin.token, web.id, { name }))
  );
  if (!bug || !ui || !docs || !login) {
    throw new Error("the labels were not created");
  }
  const { Done: done, "In Progress": inProgress } = await stateIds(api, ann.token, web.id);
  if (!done || !inProgress) {
    throw new Error("Web's states hold no Done or no In Progress");
  }
  // ann's work item, in Backlog, of no priority, assigned to bob and to her and labelled Bug and Docs; and her Fix the
  // logout, assigned to bob and labelled Bug, which none of the changes below names.
  const { id } = await createIssue(api, ann.token, web.id, {
    name: "Fix the login",
    assignee_ids: [bob.id, ann.id],
    label_ids: [bug.id, docs.id],
  });
  const logout = await createIssue(api, ann.token, web.id, {
    name: "Fix the logout",
    assignee_ids: [bob.id],
    label_ids: [bug.id],
  });
  const created = createdFor(bob, ann);

  const renamed = await test.step("bob renames it", async () => {
    expect(await updateIssue(api, bob.token, id, { name: "  Fix the sign-in " })).toMatchObject({
      name: "Fix the sign-in",
    });
    const renamed = changed("name", "Fix the login", "Fix the sign-in", "updated the name to");
    await expectIssueUpdated(db, id, {
      name: "Fix the sign-in",
      state: "Backlog",
      priority: "none",
      start_date: null,
      target_date: null,
      parent: null,
      completed: false,
      by: bob.email,
      assignees: [ann.email, bob.email].toSorted(),
      labels: ["Bug", "Docs"],
      subscribers: [ann.email, bob.email].toSorted(),
      activity: [...created, renamed],
      wrote: 1,
    });
    return renamed;
  });

  const toDone = await test.step("ann makes it high and moves it to Done, of the completed group", async () => {
    // Completed, the priority's row before the state's.
    expect(await updateIssue(api, ann.token, id, { state_id: done, priority: "high" })).toMatchObject({
      state_id: done,
      priority: "high",
    });
    const toDone = [
      changed("priority", "none", "high", "updated the priority to"),
      changed("state", "Backlog", "Done", "updated the state to", "Done", "Backlog"),
    ];
    await expectIssueUpdated(db, id, {
      name: "Fix the sign-in",
      state: "Done",
      priority: "high",
      start_date: null,
      target_date: null,
      parent: null,
      completed: true,
      by: ann.email,
      assignees: [ann.email, bob.email].toSorted(),
      labels: ["Bug", "Docs"],
      subscribers: [ann.email, bob.email].toSorted(),
      activity: [...created, renamed, ...toDone],
      wrote: 2,
    });
    return toDone;
  });

  const assignedIds = [ann.id, admin.id].toSorted();
  const labelledIds = [docs.id, ui.id].toSorted();
  await test.step("bob assigns it to the admin instead of him and labels it UI instead of Bug, ann and Docs kept", async () => {
    // The admin subscribed, bob kept subscribed; four rows of activity, the label added, the label taken off, the
    // account added, the account taken off; the two rows taken off, ann's, soft-deleted and bob's now; nine rows
    // in all. The work item answers its assignees and labels in id order.
    expect(
      await updateIssue(api, bob.token, id, { assignee_ids: [ann.id, admin.id], label_ids: [docs.id, ui.id] })
    ).toMatchObject({ assignee_ids: assignedIds, label_ids: labelledIds });
  });
  const bugRemoved = changed("labels", "Bug", "", "removed label ", null, "Bug");
  const bobUnassigned = changed("assignees", shownNameOf(bob.email), "", "removed assignee ", null, bob.email);
  const afterSwap = {
    name: "Fix the sign-in",
    state: "Done",
    priority: "high",
    start_date: null,
    target_date: null,
    parent: null,
    completed: true,
    by: bob.email,
    assignees: [admin.email, ann.email].toSorted(),
    labels: ["Docs", "UI"],
    subscribers: [admin.email, ann.email, bob.email].toSorted(),
    activity: [
      ...created,
      renamed,
      ...toDone,
      changed("labels", "", "UI", "added label ", "UI"),
      bugRemoved,
      assigned(admin.email),
      bobUnassigned,
    ],
    wrote: 9,
  };
  await test.step("The rows that take Bug and bob off it, written by this change and each again by a later one", async () => {
    await expectIssueUpdated(db, id, afterSwap);
  });

  await test.step("ann sends its name, state, priority, assignees and labels as they are, the sets in the reverse of their order", async () => {
    // Nothing changes, nothing is written, and it stays bob's last change.
    expect(
      await updateIssue(api, ann.token, id, {
        name: "Fix the sign-in",
        state_id: done,
        priority: "high",
        assignee_ids: assignedIds.toReversed(),
        label_ids: labelledIds.toReversed(),
      })
    ).toMatchObject({ name: "Fix the sign-in", state_id: done, assignee_ids: assignedIds, label_ids: labelledIds });
    await expectIssueUpdated(db, id, afterSwap);
  });

  const addedAgain =
    await test.step("ann assigns bob again and labels it Bug again and Login, the two in the reverse of their ids' order", async () => {
      // Their rows of activity in id order, then bob's; bob, subscribed still, is not subscribed again; six rows.
      const again = [bug, login].toSorted(byId);
      expect(
        await updateIssue(api, ann.token, id, {
          assignee_ids: [ann.id, admin.id, bob.id],
          label_ids: [docs.id, ui.id, ...again.map((label) => label.id).toReversed()],
        })
      ).toMatchObject({
        assignee_ids: [ann.id, admin.id, bob.id].toSorted(),
        label_ids: [docs.id, ui.id, bug.id, login.id].toSorted(),
      });
      const addedAgain = {
        ...afterSwap,
        by: ann.email,
        assignees: [admin.email, ann.email, bob.email].toSorted(),
        labels: ["Bug", "Docs", "Login", "UI"],
        activity: [
          ...afterSwap.activity,
          ...again.map((label) => changed("labels", "", label.name, "added label ", label.name)),
          assigned(bob.email),
        ],
        wrote: 6,
      };
      await expectIssueUpdated(db, id, addedAgain);
      return addedAgain;
    });

  const bugOff = await test.step("bob takes Bug off it, nothing else: a change, its two rows", async () => {
    // The Bug he took off before keeps that change's stamps.
    await updateIssue(api, bob.token, id, { label_ids: [docs.id, login.id, ui.id] });
    const bugOff = {
      ...addedAgain,
      by: bob.email,
      labels: ["Docs", "Login", "UI"],
      activity: [...addedAgain.activity, bugRemoved],
      wrote: 2,
    };
    await expectIssueUpdated(db, id, bugOff);
    return bugOff;
  });

  const bobOff = await test.step("ann takes bob off it, nothing else: a change too", async () => {
    // The bob taken off before keeps that change's stamps.
    await updateIssue(api, ann.token, id, { assignee_ids: [ann.id, admin.id] });
    const bobOff = {
      ...bugOff,
      by: ann.email,
      assignees: [admin.email, ann.email].toSorted(),
      activity: [...bugOff.activity, bobUnassigned],
      wrote: 2,
    };
    await expectIssueUpdated(db, id, bobOff);
    return bobOff;
  });

  const movedBack = await test.step("bob moves it back to In Progress: completed no more", async () => {
    await updateIssue(api, bob.token, id, { state_id: inProgress });
    const movedBack = {
      ...bobOff,
      state: "In Progress",
      completed: false,
      by: bob.email,
      activity: [
        ...bobOff.activity,
        changed("state", "Done", "In Progress", "updated the state to", "In Progress", "Done"),
      ],
      wrote: 1,
    };
    await expectIssueUpdated(db, id, movedBack);
    return movedBack;
  });

  const dated =
    await test.step("ann gives it a start date and a target date, the 12th and the 19th of October", async () => {
      // A row each, the start date's first.
      await updateIssue(api, ann.token, id, { start_date: "2026-10-12", target_date: "2026-10-19" });
      const dated = {
        ...movedBack,
        start_date: "2026-10-12",
        target_date: "2026-10-19",
        by: ann.email,
        activity: [
          ...movedBack.activity,
          changed("start_date", "", "2026-10-12", "updated the start date to "),
          changed("target_date", "", "2026-10-19", "updated the target date to"),
        ],
        wrote: 2,
      };
      await expectIssueUpdated(db, id, dated);
      return dated;
    });
  const cleared =
    await test.step("The dates it then has are held in order, each given one merged with the one it keeps", async () => {
      // A start date alone after the target date is refused at start_date, a target date alone before the start date
      // at target_date, writing nothing; both moved past the target date it had, in order, are taken.
      expect(await issueUpdated(api, bob.token, id, { start_date: "2026-10-20" })).toEqual({
        status: 422,
        code: "validation_failed",
        errors: [{ field: "start_date", code: "not_allowed" }],
      });
      expect(await issueUpdated(api, bob.token, id, { target_date: "2026-10-11" })).toEqual({
        status: 422,
        code: "validation_failed",
        errors: [{ field: "target_date", code: "not_allowed" }],
      });
      await expectIssueUpdated(db, id, dated);
      await updateIssue(api, bob.token, id, { start_date: "2026-10-20", target_date: "2026-10-26" });
      const redated = {
        ...dated,
        start_date: "2026-10-20",
        target_date: "2026-10-26",
        by: bob.email,
        activity: [
          ...dated.activity,
          changed("start_date", "2026-10-12", "2026-10-20", "updated the start date to "),
          changed("target_date", "2026-10-19", "2026-10-26", "updated the target date to"),
        ],
        wrote: 2,
      };
      await expectIssueUpdated(db, id, redated);
      // bob clears its target date: its row's new value is "".
      await updateIssue(api, bob.token, id, { target_date: null });
      const cleared = {
        ...redated,
        target_date: null,
        activity: [...redated.activity, changed("target_date", "2026-10-26", "", "updated the target date to")],
        wrote: 1,
      };
      await expectIssueUpdated(db, id, cleared);
      return cleared;
    });

  await test.step("A priority in another case (the contract's values are lower case)", async () => {
    // An account and a label named twice are refused before the work item is read, the three at once, as they are
    // for a work item that is not there; a state and a label Web lacks under the lock, the two at once. Neither
    // refused change writes anything: it stays bob's last change.
    const malformed: IssueUpdate = {
      name: "Fix it",
      // @ts-expect-error -- a priority in another case breaks the contract on purpose
      priority: "High",
      assignee_ids: [ann.id, ann.id],
      label_ids: [ui.id, ui.id],
    };
    const refusedValues = {
      status: 422,
      code: "validation_failed",
      errors: [
        { field: "priority", code: "invalid_format" },
        { field: "assignee_ids[1]", code: "duplicate" },
        { field: "label_ids[1]", code: "duplicate" },
      ],
    };
    expect(await issueUpdated(api, ann.token, id, malformed)).toEqual(refusedValues);
    expect(await issueUpdated(api, ann.token, crypto.randomUUID(), malformed)).toEqual(refusedValues);
    expect(
      await issueUpdated(api, ann.token, id, {
        name: "Fix it",
        state_id: crypto.randomUUID(),
        label_ids: [crypto.randomUUID()],
      })
    ).toEqual({
      status: 422,
      code: "validation_failed",
      errors: [
        { field: "state_id", code: "not_allowed" },
        { field: "label_ids[0]", code: "not_allowed" },
      ],
    });
    await expectIssueUpdated(db, id, cleared);
  });

  await test.step("Fix the logout, which shares bob and Bug with it, is as ann created it", async () => {
    // No change above wrote a row of it.
    await expectIssueCreated(db, logout.id, {
      sequence_id: 2,
      name: "Fix the logout",
      state: "Backlog",
      priority: "none",
      start_date: null,
      target_date: null,
      sort_order: logout.sort_order,
      parent: null,
      completed: false,
      by: ann.email,
      assignees: [bob.email],
      labels: ["Bug"],
      subscribers: [ann.email, bob.email].toSorted(),
      activity: createdFor(bob),
    });
  });

  await test.step("An archived work item is not changed (409 issue.archived): ann's Ship it, in Done, which she archives", async () => {
    // Bob's change writes nothing, so it stays ann's archiving.
    const shipped = await createIssue(api, ann.token, web.id, { name: "Ship it", state_id: done });
    expect((await issueArchived(api, ann.token, shipped.id)).status).toBe(200);
    const shippedArchived = { archived: true, by: ann.email, activity: [...createdFor(), archivedRow] };
    await expectIssueArchival(db, shipped.id, shippedArchived);
    expect(await issueUpdated(api, bob.token, shipped.id, { target_date: "2026-10-19" })).toEqual({
      status: 409,
      code: "issue.archived",
    });
    await expectIssueArchival(db, shipped.id, shippedArchived);
  });
});
