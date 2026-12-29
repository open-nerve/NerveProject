import { acmeWorld } from "../../fixtures/acme-world";
import { expectArrival } from "../../fixtures/addresses";
import {
  type Api,
  addProjectMembers,
  archiveProject,
  changeRole,
  createProject,
  createLabel,
  createWorkspace,
  inviteAndAccept,
  projectMembershipOf,
  projectMemberWrites,
  slugFor,
} from "../../fixtures/api";
import { expectIssuePage } from "../../fixtures/assert/issue";
import { storedRows } from "../../fixtures/assert/stored";
import { accountId, emailFor, named, password } from "../../fixtures/auth";
import { signInPath, submitSignIn } from "../../fixtures/auth-pages";
import type { Page, TestInfo } from "@playwright/test";
import { watchPage } from "../../fixtures/browser";
import { descriptionOf } from "../../fixtures/locators/issue-detail";
import { groupHeaders, issueBlock, issueRow, listGroup } from "../../fixtures/locators/issue-list";
import { closePeekButton, peekView } from "../../fixtures/locators/issue-peek";
import {
  addFilterButton,
  displayButton,
  groupByToggle,
  removeFilterButtons,
} from "../../fixtures/locators/list-controls";
import { mainSidebar, workspaceMenuButton } from "../../fixtures/locators/workspace-menu";
import { LONG_NAME, expectInSight } from "../../fixtures/page-header";
import { namedPerson, newAccount, registerOnboarded } from "../../fixtures/people";
import { answerTo, readsSettled, recordApi, sentHeld } from "../../fixtures/requests";
import { addCondition, displayPanel } from "../../fixtures/issue-filters-page";
import {
  expectListPageQuiet,
  issueListProject,
  openIssueList,
  scrollToLastListRow,
} from "../../fixtures/issue-list-page";
import { createIssueComment } from "../../fixtures/comments";
import { createIssue, listMemberIssues, memberIssuesListed, type MemberIssueQuery } from "../../fixtures/issues";
import { expect, test } from "../../fixtures/test";

test("I19 (API): A reads B's three distinct relations across only A's live projects; A-only and C-only defeat wrong-target substitutions, own-only follows A and workspace guests are refused", async ({
  api,
  db,
}, info) => {
  const admin = await newAccount(api, info, "admin");
  const a = await newAccount(api, info, "a"),
    b = await newAccount(api, info, "b"),
    c = await newAccount(api, info, "c");
  const slug = slugFor(info);
  await createWorkspace(api, admin.token, { name: "Acme", slug });
  for (const who of [a, b, c]) {
    await inviteAndAccept(api, admin.token, slug, who, 15);
  }
  const projects: Awaited<ReturnType<typeof createProject>>[] = [];
  for (const name of ["Visible", "Second", "Hidden", "Exited", "Archived", "Own"]) {
    const p = await createProject(api, admin.token, slug, { name, identifier: name.toUpperCase(), network: 0 });
    await addProjectMembers(
      api,
      admin.token,
      p.id,
      [b, c, ...(name === "Hidden" ? [] : [a])].map((who) => ({ member_id: who.id, role: 15 as const }))
    );
    projects.push(p);
  }
  const [visible, second, hidden, exited, archived, own] = projects;
  if (!visible || !second || !hidden || !exited || !archived || !own) throw new Error("missing projects");
  const assigned = await createIssue(api, c.token, visible.id, { name: "B assigned", assignee_ids: [b.id] });
  const created = await createIssue(api, b.token, visible.id, { name: "B created", assignee_ids: [c.id] });
  const subscribed = await createIssue(api, c.token, visible.id, { name: "B subscribed" });
  const comment = await createIssueComment(api, b.token, subscribed.id, "<p>Following</p>");
  expect(comment).toMatchObject({ actor_id: b.id, issue_id: subscribed.id });
  const aOnly = await createIssue(api, a.token, visible.id, { name: "A only", assignee_ids: [a.id] });
  const cOnly = await createIssue(api, c.token, visible.id, { name: "C only", assignee_ids: [c.id] });
  const across = await createIssue(api, b.token, second.id, { name: "B across", assignee_ids: [b.id] });
  for (const p of [hidden, exited, archived]) {
    await createIssue(api, b.token, p.id, { name: "Not in caller scope", assignee_ids: [b.id] });
  }
  expect(await projectMemberWrites(api, exited.id).leave(a.token)).toEqual({ status: 204 });
  await archiveProject(api, admin.token, archived.id);
  // The automatic subscriptions are intentional, not a fabricated disjoint three-way relation.
  for (const [item, subscribers] of [
    [assigned, [b.id, c.id]],
    [created, [b.id, c.id]],
    [subscribed, [b.id, c.id]],
    [aOnly, [a.id]],
    [cOnly, [c.id]],
  ] as const) {
    expect(
      (await storedRows(db, "issue_subscribers", { issue_id: item.id, deleted: false }, "subscriber_id")).map(
        (row) => row.subscriber_id
      )
    ).toEqual([...subscribers].toSorted());
  }
  const expected = {
    assigned: { [a.id]: [aOnly.id], [b.id]: [assigned.id, across.id], [c.id]: [created.id, cOnly.id] },
    created: { [a.id]: [aOnly.id], [b.id]: [created.id, across.id], [c.id]: [assigned.id, subscribed.id, cOnly.id] },
    subscribed: {
      [a.id]: [aOnly.id],
      [b.id]: [assigned.id, created.id, subscribed.id, across.id],
      [c.id]: [assigned.id, created.id, subscribed.id, cOnly.id],
    },
  };
  for (const relation of ["assigned", "created", "subscribed"] as const) {
    for (const target of [a, b, c]) {
      const page = await listMemberIssues(api, a.token, slug, target.id, { relation });
      expect(page.total).toBe(expected[relation][target.id]!.length);
      expect(page.next_cursor).toBeNull();
      expect(page.data?.map((i) => i.id).toSorted()).toEqual(expected[relation][target.id]!.toSorted());
    }
    const grouped = await listMemberIssues(api, a.token, slug, b.id, { relation, group_by: "project_id" });
    expect(grouped.total).toBe(expected[relation][b.id]!.length);
    expect(grouped.groups?.map((g) => g.key)).toEqual([visible.id, second.id].toSorted());
    expect(
      grouped.groups
        ?.flatMap((g) => g.data ?? [])
        .map((i) => i.id)
        .toSorted()
    ).toEqual(expected[relation][b.id]!.toSorted());
    expectIssuePage(
      await listMemberIssues(api, a.token, slug, b.id, { relation, project_id: [hidden.id, exited.id, archived.id] }),
      []
    );
  }
  const ownItem = await createIssue(api, a.token, own.id, { name: "A own, B assigned", assignee_ids: [b.id] });
  const notOwn = await createIssue(api, c.token, own.id, { name: "C own, B assigned", assignee_ids: [b.id] });
  expect(
    await projectMemberWrites(api, own.id).change(
      admin.token,
      await projectMembershipOf(api, admin.token, own.id, a.id),
      5
    )
  ).toEqual({ status: 200 });
  for (const relation of ["assigned", "subscribed"] as const) {
    const query: MemberIssueQuery = { relation, project_id: [own.id] };
    expectIssuePage(await listMemberIssues(api, a.token, slug, b.id, query), [ownItem.id]);
    expectIssuePage(await listMemberIssues(api, b.token, slug, b.id, query), [notOwn.id, ownItem.id]);
  }
  await changeRole(api, admin.token, slug, a.id, 5);
  for (const relation of ["assigned", "created", "subscribed"] as const) {
    expect(await memberIssuesListed(api, a.token, slug, b.id, { relation })).toEqual({
      status: 403,
      code: "forbidden",
    });
  }
});

async function profileProject(api: Api, info: TestInfo) {
  const seed = await issueListProject(api, info);
  const a = seed.member;
  const onboard = async (label: string) => {
    const email = emailFor(info, label);
    const tokens = await registerOnboarded(api, email);
    const who = { id: await accountId(api, tokens.access_token), email, token: tokens.access_token };
    await named(api, who.token, { first_name: label, last_name: "Profile", display_name: label });
    return who;
  };
  const [b, c] = await Promise.all([onboard("Bob"), onboard("Carol")]);
  await inviteAndAccept(api, a.token, seed.slug, b, 15);
  await inviteAndAccept(api, a.token, seed.slug, c, 20);
  await addProjectMembers(api, a.token, seed.project.id, [
    { member_id: b.id, role: 15 },
    { member_id: c.id, role: 20 },
  ]);
  const projects: Awaited<ReturnType<typeof createProject>>[] = [];
  for (const name of ["Second", "Hidden", "Exited", "Archived", "Own"]) {
    const project = await createProject(api, c.token, seed.slug, { name, identifier: name.toUpperCase(), network: 0 });
    await addProjectMembers(api, c.token, project.id, [
      { member_id: b.id, role: 15 },
      ...(name === "Hidden" ? [] : [{ member_id: a.id, role: 20 as const }]),
    ]);
    projects.push(project);
  }
  const [second, hidden, exited, archived, own] = projects;
  if (!second || !hidden || !exited || !archived || !own) throw new Error("missing profile scope projects");
  const label = await createLabel(api, a.token, seed.project.id, { name: "Visible label" });
  const assigned = await createIssue(api, c.token, seed.project.id, {
    name: "B assigned",
    assignee_ids: [b.id],
    priority: "high",
    label_ids: [label.id],
    state_id: seed.states["In Progress"],
  });
  const created = await createIssue(api, b.token, seed.project.id, {
    name: "B created",
    assignee_ids: [c.id],
    priority: "high",
    label_ids: [label.id],
  });
  const subscribed = await createIssue(api, c.token, seed.project.id, {
    name: "B subscribed",
    priority: "high",
    label_ids: [label.id],
  });
  await createIssueComment(api, b.token, subscribed.id, "<p>Following</p>");
  const aOnly = await createIssue(api, a.token, seed.project.id, {
    name: "A only",
    assignee_ids: [a.id],
    priority: "low",
  });
  const cOnly = await createIssue(api, c.token, seed.project.id, {
    name: "C only",
    assignee_ids: [c.id],
    priority: "low",
  });
  const across = await createIssue(api, b.token, second.id, {
    name: "B across",
    assignee_ids: [b.id],
    priority: "medium",
  });
  for (const project of [hidden, exited, archived]) {
    await createIssue(api, b.token, project.id, { name: `Hidden scope ${project.name}`, assignee_ids: [b.id] });
  }
  expect(await projectMemberWrites(api, exited.id).leave(a.token)).toEqual({ status: 204 });
  await archiveProject(api, c.token, archived.id);
  const ownItem = await createIssue(api, a.token, own.id, {
    name: "A own B assigned",
    assignee_ids: [b.id],
    priority: "high",
  });
  const notOwn = await createIssue(api, c.token, own.id, {
    name: "C own B assigned",
    assignee_ids: [b.id],
    priority: "high",
  });
  expect(
    await projectMemberWrites(api, own.id).change(c.token, await projectMembershipOf(api, c.token, own.id, a.id), 5)
  ).toEqual({ status: 200 });
  return {
    ...seed,
    a,
    b,
    c,
    label,
    second,
    hidden,
    exited,
    archived,
    own,
    assigned,
    created,
    subscribed,
    aOnly,
    cOnly,
    across,
    ownItem,
    notOwn,
  };
}
function memberPath(slug: string, id: string) {
  return `/api/v0/workspaces/${slug}/members/${id}/issues`;
}
function profileReads(page: Page, path: string) {
  const queries: URLSearchParams[] = [];
  page.on("request", (request) => {
    const url = new URL(request.url());
    if (request.method() === "GET" && url.pathname === path) queries.push(url.searchParams);
  });
  return queries;
}
async function profileRows(page: Page, ids: readonly string[]) {
  await expect
    .poll(() =>
      page
        .locator('[id^="issue_"]')
        .evaluateAll((rows) => [...new Set(rows.map((row) => row.id.split("_")[1]))].toSorted())
    )
    .toEqual([...ids].toSorted());
}
async function profileGroup(page: Page, name: string, path: string) {
  const panel = await displayPanel(page);
  const group = groupByToggle(panel).locator("../..");
  const button = group.getByRole("button", { name, exact: true });
  const answer = await answerTo(page, "GET", path, () => button.click());
  await expect(button).toHaveAttribute("aria-pressed", "true");
  await page.keyboard.press("Escape");
  expect(answer.status()).toBe(200);
  return answer;
}
const isLabelRead = (request: string) => /^GET \/api\/v0\/(workspaces|projects)\/[^/]+\/labels$/.test(request);

test("I19 (page): three real relation tabs and both layouts group only the caller's visible scope, including an admin's own-only project", async ({
  api,
  page,
}, info) => {
  const seed = await profileProject(api, info);
  const { slug, b } = seed;
  const path = memberPath(slug, b.id);
  const queries = profileReads(page, path);
  const { watch } = await openIssueList(page, { ...seed, path: `/${slug}/profile/${b.id}/assigned` });
  const relations = [
    ["Assigned", "assigned", [seed.assigned.id, seed.across.id, seed.ownItem.id]],
    ["Created", "created", [seed.created.id, seed.across.id]],
    [
      "Subscribed",
      "subscribed",
      [seed.assigned.id, seed.created.id, seed.subscribed.id, seed.across.id, seed.ownItem.id],
    ],
  ] as const;
  for (const [title, relation, ids] of relations) {
    if (relation !== "assigned") await page.getByRole("link", { name: title, exact: true }).click();
    await expectArrival(page, `/${slug}/profile/${b.id}/${relation}`);
    await profileRows(page, ids);
    for (const layout of ["List Layout", "Board Layout"] as const) {
      const button = page.getByRole("button", { name: layout, exact: true });
      if ((await button.getAttribute("aria-pressed")) !== "true") {
        expect((await answerTo(page, "GET", path, () => button.click())).status()).toBe(200);
      }
      for (const [name, group] of [
        ["Project", "project_id"],
        ["State groups", "state_group"],
        ["Priority", "priority"],
        ["Labels", "label_id"],
      ]) {
        const answer = await profileGroup(page, name!, path);
        expect(await answer.json()).toMatchObject({ total: ids.length });
        await profileRows(page, ids);
        expect(Object.fromEntries(queries.at(-1)!)).toMatchObject({ relation, group_by: group });
        await expect(page.getByText(seed.notOwn.name, { exact: true })).toHaveCount(0);
        await expect(page.getByText(/^Hidden scope /)).toHaveCount(0);
      }
    }
  }
  expect(
    watch.apiRequests.filter((request) => request.startsWith("PATCH ") && request.endsWith("/preferences"))
  ).toEqual([]);
  expect([...new Set(watch.apiRequests.filter(isLabelRead))]).toEqual([`GET /api/v0/workspaces/${slug}/labels`]);
  await expectListPageQuiet(page, watch);
});

test("I19 (page): a created group keeps its relation and project restriction on page two, reload and shared views while another target and account retain their own settings", async ({
  api,
  page,
}, info) => {
  const seed = await profileProject(api, info);
  const { slug, b, c, member, project } = seed;
  const rows: string[] = [];
  for (const index of Array.from({ length: 51 }, (_, index) => index)) {
    rows.push(
      (
        await createIssue(api, b.token, project.id, {
          name: `Created page ${index + 1}`,
          assignee_ids: [c.id],
          priority: "high",
        })
      ).id
    );
  }
  const path = memberPath(slug, b.id);
  const queries = profileReads(page, path);
  const url = `/${slug}/profile/${b.id}/created`;
  const recorded = recordApi(page);
  const { watch } = await openIssueList(page, { ...seed, path: url });
  await expect(page.getByRole("link", { name: "Created", exact: true })).toHaveAttribute("aria-current", "page");
  await addCondition(page, "Projects");
  await answerTo(page, "GET", path, () => page.getByRole("option", { name: "Web", exact: true }).click());
  await page.keyboard.press("Escape");
  await addCondition(page, "Priority");
  await answerTo(page, "GET", path, () => page.getByRole("option", { name: "High", exact: true }).click());
  await page.keyboard.press("Escape");
  const grouped = await profileGroup(page, "Priority", path);
  expect(await grouped.json()).toMatchObject({ total: 52, groups: [{ key: "high", total: 52 }] });
  const high = listGroup(page, "High");
  await expect(groupHeaders(high)).toHaveText("High52");
  await expect(high.locator('[id^="issue_"]')).toHaveCount(50);
  await scrollToLastListRow(high);
  expect(
    (await answerTo(page, "GET", path, () => high.getByRole("button", { name: /^Load more/ }).click())).status()
  ).toBe(200);
  await profileRows(page, [seed.created.id, ...rows]);
  await expect(high.getByRole("button", { name: /^Load more/ })).toHaveCount(0);
  expect(Object.fromEntries(queries.find((query) => query.has("cursor"))!)).toMatchObject({
    relation: "created",
    group_by: "priority",
    group_key: "high",
    project_id: project.id,
    priority: "high",
    limit: "50",
  });
  await page.reload();
  await expect(groupHeaders(listGroup(page, "High"))).toHaveText("High52");
  expect(Object.fromEntries(queries.at(-1)!)).toMatchObject({
    relation: "created",
    group_by: "priority",
    project_id: project.id,
    priority: "high",
  });
  await page.getByRole("link", { name: "Assigned", exact: true }).click();
  await profileRows(page, [seed.assigned.id]);
  expect(Object.fromEntries(queries.at(-1)!)).toMatchObject({
    relation: "assigned",
    group_by: "priority",
    project_id: project.id,
    priority: "high",
  });
  // The current user's real sidebar route changes the target without injecting preferences.
  await mainSidebar(page).getByRole("link", { name: "Your work", exact: true }).click();
  await expectArrival(page, `/${slug}/profile/${member.id}/assigned`);
  await profileRows(page, [seed.aOnly.id]);
  await expect(removeFilterButtons(page)).toHaveCount(0);
  await page.goBack();
  await expectArrival(page, `/${slug}/profile/${b.id}/assigned`);
  await profileRows(page, [seed.assigned.id]);
  await expect(removeFilterButtons(page)).toHaveCount(2);
  // Sign out and sign in through the real UI in the SAME context; local preferences remain in storage. The list shows
  // what it held while it reads again, and nerve refuses a read whose session has ended meanwhile.
  await workspaceMenuButton(page).click();
  await readsSettled(recorded);
  await page.getByRole("menuitem", { name: "Sign out", exact: true }).click();
  await expect(page.getByRole("textbox", { name: "Email", exact: true })).toBeVisible();
  await page.goto(signInPath(`/${slug}/profile/${b.id}/assigned`));
  expect(await submitSignIn(page, c.email, password)).toBe(200);
  await expectArrival(page, `/${slug}/profile/${b.id}/assigned`);
  await expect(issueBlock(page, seed.across.id)).toBeAttached();
  await expect(issueBlock(page, seed.notOwn.id)).toBeAttached();
  await expect(removeFilterButtons(page)).toHaveCount(0);
  await expectListPageQuiet(page, watch);
});

test("I19 (page): view and target navigation end the old display panel and late member read", async ({
  api,
  page,
}, info) => {
  const seed = await profileProject(api, info);
  const path = memberPath(seed.slug, seed.b.id);
  const { watch } = await openIssueList(page, { ...seed, path: `/${seed.slug}/profile/${seed.b.id}/assigned` });
  await profileRows(page, [seed.assigned.id, seed.across.id, seed.ownItem.id]);
  const oldPanel = await displayPanel(page);
  const oldId = await oldPanel.getAttribute("id");
  const held = await sentHeld(page, "GET", path, () =>
    page.getByRole("link", { name: "Created", exact: true }).click()
  );
  await expect(page.locator(`[id="${oldId}"]`)).toHaveCount(0);
  await mainSidebar(page).getByRole("link", { name: "Your work", exact: true }).click();
  await expectArrival(page, `/${seed.slug}/profile/${seed.a.id}/assigned`);
  await profileRows(page, [seed.aOnly.id]);
  expect((await held.release()).status()).toBe(200);
  await profileRows(page, [seed.aOnly.id]);
  await expect(displayButton(page)).toHaveAttribute("aria-expanded", "false");
  await page.goBack();
  await expectArrival(page, `/${seed.slug}/profile/${seed.b.id}/created`);
  await profileRows(page, [seed.created.id, seed.across.id]);
  await expect(page.locator(`[id="${oldId}"]`)).toHaveCount(0);
  await expectListPageQuiet(page, watch);
});

// The member's name, as long as it is, is cut short in the page's crumb: the header keeps the list's display clear of the
// member's card beside it, and, on a phone, the button that opens the card in the page. Where the card leaves the page
// little room, its tabs take a second line.
test("I19 (page): the header of a member's work items has its controls in sight, the member's name long", async ({
  api,
  signedInPage,
}, info) => {
  const { alice, bob, slug } = await acmeWorld(api, info, namedPerson, "alice", { bob: [15, 15] });
  await named(api, bob.token, { first_name: LONG_NAME });
  const page = await signedInPage(alice.tokens);
  const path = `/${slug}/profile/${bob.id}/assigned`;
  const crumb = page.getByText(`${LONG_NAME} Work`, { exact: true });
  await expectInSight(page, path, crumb, displayButton(page), [1280, 900]);
  await expectInSight(page, path, crumb, page.getByRole("button", { name: "Toggle details", exact: true }), [480, 390]);
  const tab = page.getByRole("link", { name: "Subscribed", exact: true });
  await expectInSight(page, path, tab, undefined, [1280, 768]);
  // beside the card on a window this narrow the crumb has no room left at all
  await expectInSight(page, path, tab, displayButton(page), [768]);
});

// A label selected from a visible detail remains a real restriction after a cold profile reload, its option still
// named there, the workspace's label catalog read once before the reload and once after.
test("I19 (page): a label selected still restricts a member's work items after a reload", async ({
  api,
  page,
}, info) => {
  const seed = await profileProject(api, info);
  const path = memberPath(seed.slug, seed.b.id);
  const queries = profileReads(page, path);
  const { watch } = await openIssueList(page, { ...seed, path: `/${seed.slug}/profile/${seed.b.id}/assigned` });
  await issueRow(page, seed.assigned.id).getByText(seed.assigned.name, { exact: true }).click();
  const peek = peekView(page);
  // This story seeds the label directory after detail loading; C10 owns interactions during editor loading.
  await expect(descriptionOf(peek, seed.assigned.id)).toBeVisible();
  const labels = peek.getByRole("button", { name: `Labels: ${seed.assigned.name}`, exact: true });
  await labels.click();
  await expect(page.getByRole("option", { name: seed.label.name, exact: true })).toBeVisible();
  await page.keyboard.press("Escape");
  await closePeekButton(peek).click();
  await addCondition(page, "Label");
  // with its project's name beside it: the page is of several projects, whose labels may be called the same
  const labelled = { name: `${seed.label.name} · ${seed.project.name}`, exact: true };
  expect((await answerTo(page, "GET", path, () => page.getByRole("option", labelled).click())).status()).toBe(200);
  await page.keyboard.press("Escape");
  await profileRows(page, [seed.assigned.id]);
  const before = [`GET /api/v0/workspaces/${seed.slug}/labels`, `GET /api/v0/projects/${seed.project.id}/labels`];
  expect(watch.apiRequests.filter(isLabelRead)).toEqual(before);
  await page.reload();
  await profileRows(page, [seed.assigned.id]);
  expect(Object.fromEntries(queries.at(-1)!)).toMatchObject({ relation: "assigned", label_id: seed.label.id });
  await expect(removeFilterButtons(page)).toHaveCount(1);
  await expect(page.getByRole("button", labelled)).toBeVisible();
  await expect.poll(() => watch.apiRequests.filter(isLabelRead)).toEqual([...before, before[0]]);
  await expectListPageQuiet(page, watch);
});

test("I19 (page): a workspace guest has neither toolbar nor member issue read on desktop or mobile", async ({
  api,
  signedInPage,
}, info) => {
  const seed = await profileProject(api, info);
  const tokens = await registerOnboarded(api, emailFor(info, "profile-guest"));
  await inviteAndAccept(
    api,
    seed.a.token,
    seed.slug,
    { email: emailFor(info, "profile-guest"), token: tokens.access_token },
    5
  );
  const page = await signedInPage(tokens);
  const watch = await watchPage(page);
  for (const viewport of [
    { width: 1280, height: 800 },
    { width: 390, height: 844 },
  ]) {
    await page.setViewportSize(viewport);
    await page.goto(`/${seed.slug}/profile/${seed.b.id}/assigned`);
    await expect(page.getByText("You do not have the permission to access this page.", { exact: true })).toBeVisible();
    await expect(displayButton(page)).toHaveCount(0);
    await expect(addFilterButton(page)).toHaveCount(0);
    await expect(page.getByRole("button", { name: /^(List|Board) Layout$/ })).toHaveCount(0);
    await expect(page.getByRole("link", { name: /^(Assigned|Created|Subscribed)$/ })).toHaveCount(0);
  }
  expect(watch.apiRequests.filter((request) => /GET .*\/members\/[^/]+\/issues$/.test(request))).toEqual([]);
  await expectListPageQuiet(page, watch);
});
