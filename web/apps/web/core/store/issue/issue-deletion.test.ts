/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */

// What a deletion nerve confirms does to the rest of its project: the open detail of another work item, the writes and
// the reads out at that moment.

import type { Issue } from "@nerve/api-client";
import { E_SORT_ORDER } from "@nerve/constants";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { json, noContent, problem, type Call, type Endpoint } from "@/lib/auth/fake-nerve";
import { settle, track, until } from "@/lib/auth/fake-time";
import { SessionChangedError } from "@/lib/auth/token-manager";
import { accountOf } from "@/store/member/fake-users";
import { stateOf } from "@/store/project/fake-projects";
import { loadWorkspaces } from "@/store/workspace/fake-workspaces";
import { seedAccount } from "@/store/user/fake-account";
import {
  descriptionVersionOf,
  draftOf,
  issueActivityOf,
  issueCommentOf,
  issueDetailOf,
  issueLinkOf,
  issueOf,
  issuePageOf,
  issueReactionOf,
  requestedIssue,
} from "./fake-issues";
import { deletedIssue, issueStoreTab, wholeView } from "./fake-issue-tab";
import { IssueListBinding } from "./helpers/issue-list-binding";

let tab: Awaited<ReturnType<typeof issueStoreTab>>;
const root = () => tab.app.issue;
const detail = () => root().issueDetail;
const drafts = () => root().workspaceDraftIssues;

const LATER = "2026-10-29T00:00:00Z";
const X = "/api/v0/issues/x";
const opened = { ...issueDetailOf("x"), sub_issues_count: 2 };
const kept: Issue = { ...issueOf("kept"), parent_id: "x" };
const child: Issue = { ...issueOf("child"), parent_id: "x" };
const loose = issueOf("loose");
const other = issueOf("other");
const relationTo = (issue: Issue) => ({
  id: `to-${issue.id}`,
  relation_type: "blocking",
  issue,
  created_at: issue.created_at,
});

/** What nerve holds, by the path that reads it; a path in `parked` waits for the test's own answer. */
let nerveHolds: Record<string, unknown>;
let parked: Set<string>;
const answerRead = (call: Call) => {
  if (call.method === "GET" && !parked.has(call.path) && call.path in nerveHolds)
    call.answer(json(200, nerveHolds[call.path]));
};

beforeEach(async () => {
  vi.useFakeTimers();
  tab = await issueStoreTab();
  await seedAccount(tab.nerve, tab.app.user, accountOf("actor"));
  parked = new Set();
  nerveHolds = {
    [X]: opened,
    "/api/v0/workspaces/ws/issues/A-1": opened,
    [`${X}/activities`]: { data: [issueActivityOf("activity")], next_cursor: null },
    [`${X}/comments`]: { data: [issueCommentOf("comment")], next_cursor: null },
    [`${X}/links`]: { data: [issueLinkOf("link")] },
    [`${X}/reactions`]: { data: [issueReactionOf("reaction")] },
    [`${X}/relations`]: { data: [relationTo(issueOf("related"))] },
    [`${X}/sub-issues`]: { data: [kept, child] },
    [`${X}/description-versions`]: { data: [descriptionVersionOf("version")], next_cursor: null },
    "/api/v0/projects/A/states": { data: [{ ...stateOf(tab.project, "Todo", "unstarted", 1000), id: "state" }] },
    "/api/v0/workspaces/ws/drafts": { data: [draftOf("draft")], total: 1, next_cursor: null },
  };
  tab.nerve.respond = answerRead;
  root().acceptListIssues([loose, other], root().captureRead());
});
afterEach(() => {
  tab.app.dispose();
});

/** Everything the detail of x shows, by the accessors its components read. */
const shown = () => ({
  title: root().issues.getIssueById("x")?.name,
  activity: detail().activity.getActivitiesByIssueId("x"),
  feed: detail()
    .activity.getActivityAndCommentsByIssueId("x", E_SORT_ORDER.ASC)
    ?.map((row) => row.id),
  comments: detail().comment.getCommentsByIssueId("x"),
  links: detail().link.getLinksByIssueId("x"),
  reactions: detail().reaction.getReactionsByIssueId("x"),
  relations: detail().relation.getRelationsByIssueId("x")?.blocking,
  children: detail().subIssues.subIssuesByIssueId("x"),
  versions: detail()
    .versions.getVersions("x")
    ?.map((row) => row.id),
  drafts: drafts()
    .getDrafts("ws")
    ?.map((row) => row.id),
});
const everything = {
  title: "x",
  activity: ["activity"],
  feed: ["comment", "activity"],
  comments: ["comment"],
  links: ["link"],
  reactions: { "128077": ["reaction"] },
  relations: ["related"],
  children: ["kept", "child"],
  versions: ["version"],
  drafts: ["draft"],
};
async function open() {
  for (const read of [
    () => detail().issue.fetchIssue("ws", "A", "x"),
    () => detail().versions.fetchVersions("ws", "A", "x"),
    () => drafts().fetchIssues("ws"),
  ]) {
    // oxlint-disable-next-line no-await-in-loop
    const { error } = await settle<unknown>(read(), "the open detail");
    expect(error).toBeUndefined();
  }
  expect(shown()).toEqual(everything);
  tab.nerve.calls.length = 0;
}
const requests = () => tab.nerve.calls.map((call) => `${call.method} ${call.path}`);

it("deleting another work item of the project leaves an open detail whole", async () => {
  await open();
  await deletedIssue(tab, "other");
  expect(shown()).toEqual(everything);
  expect(requests()).toEqual(["DELETE /api/v0/issues/other"]);
});

it("deleting a sub-work item from its parent's detail takes only its row", async () => {
  await open();
  nerveHolds[X] = { ...opened, sub_issues_count: 1, updated_at: LATER };
  const deleting = await requestedIssue(tab.nerve, () => detail().subIssues.deleteSubIssue("ws", "A", "x", "child"), [
    "DELETE",
    "/api/v0/issues/child",
  ]);
  deleting.call.answer(noContent());
  await settle(deleting.promise, "the deletion");
  expect(shown()).toEqual({ ...everything, children: ["kept"] });
  expect(root().issues.getIssueById("x")?.sub_issues_count).toBe(1);
  expect(requests()).toEqual(["DELETE /api/v0/issues/child", `GET ${X}`]);
});

type Write = { send: () => Promise<unknown>; endpoint: Endpoint; status: number; answer: () => unknown };
const confirmed = vi.fn();
/** restsOnWorkspace: nerve takes it by the caller's role in the workspace, none in a project (a draft's). */
const writes: Record<string, Write & { shows: () => unknown; expected: unknown; restsOnWorkspace?: true }> = {
  "a comment": {
    send: () => detail().comment.createComment("ws", "A", "x", { comment_html: "<p>new</p>" }, confirmed),
    endpoint: ["POST", `${X}/comments`],
    status: 201,
    answer: () => issueCommentOf("new"),
    shows: () => [shown().comments, confirmed.mock.calls.flat()],
    expected: [["comment", "new"], [issueCommentOf("new")]],
  },
  "a link": {
    send: () => detail().link.createLink("ws", "A", "x", { url: "https://example.test/" }),
    endpoint: ["POST", `${X}/links`],
    status: 201,
    answer: () => issueLinkOf("new"),
    shows: () => shown().links,
    expected: ["link", "new"],
  },
  "a reaction": {
    send: () => detail().reaction.createReaction("ws", "A", "x", "128078"),
    endpoint: ["POST", `${X}/reactions`],
    status: 201,
    answer: () => ({ ...issueReactionOf("new"), reaction: "128078" }),
    shows: () => shown().reactions,
    expected: { "128077": ["reaction"], "128078": ["new"] },
  },
  "a relation": {
    send: () => detail().relation.createRelation("ws", "A", "x", "blocking", ["new"]),
    endpoint: ["POST", `${X}/relations`],
    status: 201,
    answer: () => {
      nerveHolds["/api/v0/issues/new"] = issueDetailOf("new");
      return { data: [relationTo(issueOf("new"))] };
    },
    shows: () => [shown().relations, root().issues.getIssueById("new")?.name],
    expected: [["related", "new"], "new"],
  },
  "a sub-work item added": {
    send: () => detail().subIssues.createSubIssues("ws", "A", "x", ["loose"]),
    endpoint: ["POST", `${X}/sub-issues`],
    status: 200,
    answer: () => {
      const added = { ...loose, parent_id: "x", updated_at: LATER };
      nerveHolds[`${X}/sub-issues`] = { data: [kept, child, added] };
      return { data: [added] };
    },
    shows: () => shown().children,
    expected: ["kept", "child", "loose"],
  },
  "a title": {
    send: () => detail().issue.updateIssue("ws", "A", "x", { name: "New title" }),
    endpoint: ["PATCH", X],
    status: 200,
    answer: () => ({ ...opened, name: "New title", updated_at: LATER }),
    shows: () => shown().title,
    expected: "New title",
  },
  "a restored version": {
    send: () => detail().versions.restore("ws", "A", "x", "<p>earlier</p>"),
    endpoint: ["PATCH", X],
    status: 200,
    answer: () => ({ ...opened, description_html: "<p>earlier</p>", updated_at: LATER }),
    shows: () => root().issues.getIssueDetailById("x")?.description_html,
    expected: "<p>earlier</p>",
  },
  "a draft saved to be published": {
    restsOnWorkspace: true,
    send: () =>
      drafts().moveIssue(
        "ws",
        "draft",
        () => ({ payload: { name: "Published" } }),
        () => {}
      ),
    endpoint: ["PATCH", "/api/v0/drafts/draft"],
    status: 200,
    answer: () => {
      const respond = tab.nerve.respond!;
      tab.nerve.respond = (call) =>
        call.method === "POST" ? call.answer(json(201, issueDetailOf("published"))) : respond(call);
      return published();
    },
    shows: () => [shown().drafts, root().issues.getIssueById("published")?.id],
    expected: [[], "published"],
  },
  "a published draft": {
    restsOnWorkspace: true,
    send: () => {
      const respond = tab.nerve.respond!;
      tab.nerve.respond = (call) =>
        call.method === "PATCH" ? call.answer(json(200, draftOf("draft"))) : respond(call);
      return drafts().moveIssue(
        "ws",
        "draft",
        () => ({ payload: { name: "Published" } }),
        () => {}
      );
    },
    endpoint: ["POST", "/api/v0/drafts/draft/publish"],
    status: 201,
    answer: () => {
      published();
      return issueDetailOf("published");
    },
    shows: () => [shown().drafts, root().issues.getIssueById("published")?.id],
    expected: [[], "published"],
  },
};
function published() {
  nerveHolds["/api/v0/workspaces/ws/drafts"] = { data: [], total: 0, next_cursor: null };
  return draftOf("draft");
}
/** Sends the write, which waits for the test to answer it. */
async function sent({ send, endpoint: [method, path] }: Write) {
  confirmed.mockClear();
  const result = track(send());
  const request = () => tab.nerve.calls.find((call) => call.method === method && call.path === path);
  await until(() => request() !== undefined || result.settled, "the write");
  expect(result.settled).toBe(false);
  return { result, call: request()! };
}

it.each(Object.keys(writes))("%s is confirmed though another work item is deleted while it is out", async (name) => {
  const write = writes[name]!;
  await open();
  const { result, call } = await sent(write);
  await deletedIssue(tab, "other");
  call.answer(json(write.status, write.answer()));
  await until(() => result.settled, "the write's confirmation");
  expect(result.error).toBeUndefined();
  expect(write.shows()).toEqual(write.expected);
});

it.each([
  { to: "none", parent_id: null, deleted: "x" },
  { to: "another", parent_id: "other", deleted: "other" },
])("a sub-work item moved to $to is confirmed though $deleted is deleted meanwhile", async ({ parent_id, deleted }) => {
  await open();
  const moving = await requestedIssue(
    tab.nerve,
    () => detail().subIssues.updateSubIssue("ws", "A", "x", "child", { parent_id }),
    ["PATCH", "/api/v0/issues/child"]
  );
  await deletedIssue(tab, deleted);
  moving.call.answer(json(200, { ...issueDetailOf("child"), parent_id, updated_at: LATER }));
  await settle(moving.promise, "the move");
  expect(moving.result.error).toBeUndefined();
  expect(shown().children).toEqual(deleted === "x" ? undefined : ["kept"]);
});

it.each(Object.keys(writes))("%s is not confirmed once the caller lost his role while it was out", async (name) => {
  const write = writes[name]!;
  await open();
  const { result, call } = await sent(write);
  if (write.restsOnWorkspace) {
    await loadWorkspaces(tab.nerve, tab.app.workspaceRoot, [{ ...tab.workspace, role: 5 }]);
    await loadWorkspaces(tab.nerve, tab.app.workspaceRoot, [tab.workspace]);
  } else {
    const role = (member_role: typeof tab.project.member_role) =>
      tab.app.projectRoot.project.confirmProject(tab.project, (project) => ({ ...project, member_role }));
    role(null);
    role(tab.project.member_role);
  }
  // The page has read the detail anew under the role given back; the answer to the write from before adds nothing to
  // it, tells its form nothing, and is not followed by any read.
  await open();
  const before = write.shows();
  call.answer(json(write.status, write.answer()));
  await until(() => result.settled, "the write's end");
  expect(result.error).toBeInstanceOf(SessionChangedError);
  expect(shown()).toEqual(everything);
  expect(write.shows()).toEqual(before);
  expect(confirmed).not.toHaveBeenCalled();
  expect(requests()).toEqual([]);
});

it.each([
  { what: "activity", read: () => detail().activity.fetchActivities("ws", "A", "x"), row: issueActivityOf("new") },
  { what: "comments", read: () => detail().comment.fetchComments("ws", "A", "x"), row: issueCommentOf("new") },
  { what: "links", read: () => detail().link.fetchLinks("ws", "A", "x"), row: issueLinkOf("new") },
  { what: "reactions", read: () => detail().reaction.fetchReactions("ws", "A", "x"), row: issueReactionOf("new") },
] as const)("a read of the $what out while another work item is deleted is taken as it comes", async (target) => {
  await open();
  const path = `${X}/${target.what === "activity" ? "activities" : target.what}`;
  parked.add(path);
  const reading = await requestedIssue(tab.nerve, target.read as () => Promise<unknown>, ["GET", path]);
  await deletedIssue(tab, "other");
  expect(shown()).toEqual(everything);
  reading.call.answer(json(200, { data: [target.row], next_cursor: null }));
  await settle(reading.promise, "the read");
  expect(reading.result.error).toBeUndefined();
  expect(shown()[target.what]).toEqual(target.what === "reactions" ? { "128077": ["new"] } : ["new"]);
  expect(requests()).toEqual([`GET ${path}`, "DELETE /api/v0/issues/other"]);
});

// "gone" is a sub-work item of the deleted one that this tab had never read: nerve deletes it too.
it.each([
  {
    what: "relations",
    path: `${X}/relations`,
    read: () => detail().relation.fetchRelations("ws", "A", "x"),
    before: { data: [relationTo(issueOf("stays")), relationTo(issueOf("gone"))] },
    after: { data: [relationTo(issueOf("stays"))] },
    shows: { relations: ["stays"] },
  },
  {
    what: "sub-work items",
    path: `${X}/sub-issues`,
    read: () => detail().subIssues.fetchSubIssues("ws", "A", "x"),
    before: { data: [kept, { ...issueOf("gone"), parent_id: "x" }] },
    after: { data: [kept] },
    shows: { children: ["kept"] },
  },
  {
    what: "work item itself",
    path: X,
    read: () => detail().issue.fetchIssueCore("ws", "A", "x"),
    before: { ...opened, name: "Before", updated_at: "2026-10-28T00:00:01Z" },
    after: { ...opened, name: "After", updated_at: LATER },
    shows: { title: "After" },
  },
])("a read of the $what that a deletion overtakes is sent again", async ({ path, read, before, after, shows }) => {
  await open();
  parked.add(path);
  const reading = await requestedIssue<unknown>(tab.nerve, read, ["GET", path]);
  await deletedIssue(tab, "other");
  reading.call.answer(json(200, before));
  await until(() => tab.nerve.to(path).length === 2 || reading.result.settled, "the read sent again");
  expect(shown()).toEqual(everything);
  expect(root().issues.getIssueById("gone")).toBeUndefined();
  parked.delete(path);
  nerveHolds[path] = after;
  answerRead(tab.nerve.to(path)[1]!);
  await settle(reading.promise, "the read");
  expect(reading.result.error).toBeUndefined();
  expect(shown()).toEqual({ ...everything, ...shows });
  expect(root().issues.getIssueById("gone")).toBeUndefined();
  expect(tab.nerve.to(path)).toHaveLength(2);
});

it("deleting the work item itself ends all that its detail showed, and the reads of it", async () => {
  await open();
  const paths = [`${X}/comments`, `${X}/sub-issues`];
  parked = new Set(paths);
  const readings = [
    track<unknown>(detail().comment.fetchComments("ws", "A", "x")),
    track<unknown>(detail().subIssues.fetchSubIssues("ws", "A", "x")),
  ];
  await until(() => tab.nerve.calls.length === 2, "the reads");
  await deletedIssue(tab, "x");
  const nothing = Object.fromEntries(Object.keys(everything).map((key) => [key, undefined]));
  expect(shown()).toEqual({ ...nothing, drafts: ["draft"] });
  parked.clear();
  for (const path of paths) answerRead(tab.nerve.to(path)[0]!);
  await until(() => readings.every((reading) => reading.settled), "the reads' end");
  for (const { error } of readings) expect(error).toBeInstanceOf(SessionChangedError);
  expect(shown()).toEqual({ ...nothing, drafts: ["draft"] });
  expect(requests()).toEqual([...paths.map((path) => `GET ${path}`), `DELETE ${X}`]);
});

it.each(["before", "after"])(
  "a work item opened by a read sent %s its deletion here fails with nerve's 404",
  async (at) => {
    await open();
    parked.add(X);
    const early = at === "before" ? track(detail().issue.fetchIssue("ws", "A", "x")) : undefined;
    if (early) await until(() => tab.nerve.to(X).length === 1, "the read held");
    const held = tab.nerve.to(X)[0];
    await deletedIssue(tab, "x");
    tab.nerve.respond = (call) => (call.path === X ? call.answer(problem(404, "issue.not_found")) : answerRead(call));
    held?.answer(json(200, opened));
    const opening = early ?? track(detail().issue.fetchIssue("ws", "A", "x"));
    await until(() => opening.settled, "the detail");
    expect(opening.error).toMatchObject({ status: 404, problem: { code: "issue.not_found" } });
    expect(requests()).toEqual([...(early ? [`GET ${X}`] : []), `DELETE ${X}`, `GET ${X}`]);
    expect(root().issues.getIssueById("x")).toBeUndefined();
  }
);

it.each([
  { by: "id", at: X, open: () => detail().issue.fetchIssue("ws", "A", "x") },
  {
    by: "identifier",
    at: "/api/v0/workspaces/ws/issues/A-1",
    open: () => detail().issue.fetchIssueWithIdentifier("ws", "A-1"),
  },
  { by: "id", at: `${X}/reactions`, open: () => detail().issue.fetchIssue("ws", "A", "x") },
  { by: "id", at: `${X}/comments`, open: () => detail().issue.fetchIssue("ws", "A", "x") },
  { by: "id", at: `${X}/sub-issues`, open: () => detail().issue.fetchIssue("ws", "A", "x") },
])("a detail opened by $by reads to its end though a deletion lands during $at", async (target) => {
  parked.add(target.at);
  const opening = track(target.open());
  await until(() => tab.nerve.to(target.at).length === 1 || opening.settled, "the read held");
  await deletedIssue(tab, "other");
  parked.clear();
  answerRead(tab.nerve.to(target.at)[0]!);
  await until(() => opening.settled, "the detail");
  expect(opening.error).toBeUndefined();
  expect(opening.value?.id).toBe("x");
  expect(shown()).toEqual({ ...everything, versions: undefined, drafts: undefined });
});

it.each([
  { status: 200, body: { ...opened, name: "Read again", updated_at: LATER }, name: "Read again" },
  { status: 404, body: { status: 404, code: "issue.not_found" }, name: undefined },
])(
  "a work item read again as another is deleted does not stay unverified ($status)",
  async ({ status, body, name }) => {
    await open();
    parked.add(X);
    const reading = await requestedIssue(tab.nerve, () => root().issues.refreshAuthoritative("x"), ["GET", X]);
    await deletedIssue(tab, "other");
    expect(root().issues.getIssueById("x")?.name).toBe(opened.name);
    reading.call.answer(json(status, body));
    await until(() => tab.nerve.to(X).length === 2 || reading.result.settled, "the read sent again, or its end");
    tab.nerve.to(X)[1]?.answer(json(status, body));
    await until(() => reading.result.settled, "the read's end");
    expect(root().issues.getIssueById("x")?.name).toBe(name);
    expect(root().verification.isMissing("x")).toBe(status === 404);
    expect(root().verification.isUnsettled("x")).toBe(false);
  }
);

const LIST = "/api/v0/projects/A/issues";
const listOf = () =>
  new IssueListBinding(root(), {
    scope: "project",
    workspaceSlug: "ws",
    workspaceID: tab.workspace.id,
    projectID: "A",
    query: {},
  });
/** The list as nerve answers it now. */
async function reads(list: IssueListBinding, issues: Issue[]) {
  const reading = await requestedIssue(tab.nerve, () => list.fetchFirst(), ["GET", LIST]);
  reading.call.answer(json(200, issuePageOf(issues)));
  expect((await settle(reading.promise, "the list")).error).toBeUndefined();
}
/** The rows the list shows, as its layouts filter them, the count beside them, and whether any of it is stale. */
const listed = (list: IssueListBinding) => ({
  total: list.value?.total,
  rows: list.group()?.rows.flatMap((row) => root().issues.getIssueById(row.id)?.name ?? []),
  stale: wholeView(list).due().length > 0,
});
/** The page's own read of a stale list again, as nerve answers it now. */
async function readsAgain(list: IssueListBinding, issues: Issue[]) {
  const reading = await requestedIssue(tab.nerve, () => wholeView(list).refreshStale(), ["GET", LIST]);
  reading.call.answer(json(200, issuePageOf(issues)));
  expect((await settle(reading.promise, "the list again")).error).toBeUndefined();
}

it("a list whose first page is out while a work item is deleted reads that page again", async () => {
  const list = listOf();
  const reading = await requestedIssue(tab.nerve, () => list.fetchFirst(), ["GET", LIST]);
  await deletedIssue(tab, "other");
  reading.call.answer(json(200, issuePageOf([issueOf("stays"), other])));
  await until(() => tab.nerve.to(LIST).length === 2 || reading.result.settled, "the first page again");
  expect(list.loader()).toBe("init-loader");
  tab.nerve.to(LIST)[1]!.answer(json(200, issuePageOf([issueOf("stays")])));
  await settle(reading.promise, "the first page");
  expect(listed(list)).toEqual({ total: 1, rows: ["stays"], stale: false });
  expect(list.loader()).toBeUndefined();
  expect(tab.nerve.to(LIST)).toHaveLength(2);
});

// This tab holds "under" as a sub-work item of "other", though someone may have moved it since: only nerve knows
// whether the deletion of "other" took it along.
const under: Issue = { ...issueOf("under"), parent_id: "other" };
const moved: Issue = { ...issueOf("under"), updated_at: LATER };

it("a sub-work item moved away elsewhere is hidden with its former parent, and the next read brings it back", async () => {
  const list = listOf();
  // Its own sub-work item went along with it, unchanged.
  const below: Issue = { ...issueOf("below"), parent_id: "under" };
  await reads(list, [other, under, below]);
  await deletedIssue(tab, "other");
  expect(listed(list)).toEqual({ total: 0, rows: [], stale: true });
  expect(root().issues.getIssueById("under")).toBeUndefined();
  await readsAgain(list, [moved, below]);
  expect(listed(list)).toEqual({ total: 2, rows: ["under", "below"], stale: false });
  expect(root().issues.getIssueById("under")).toEqual(moved);
  expect(root().issues.held("other")).toBeNull();
});

it("a sub-work item moved away elsewhere opens by its own address after its former parent is deleted", async () => {
  await reads(listOf(), [other, under]);
  await deletedIssue(tab, "other");
  nerveHolds["/api/v0/issues/under"] = { ...issueDetailOf("under"), updated_at: LATER };
  for (const part of ["activities", "comments", "reactions", "links", "relations", "sub-issues"])
    nerveHolds[`/api/v0/issues/under/${part}`] = { data: [], next_cursor: null };
  const opening = track(detail().issue.fetchIssue("ws", "A", "under"));
  await until(() => opening.settled, "the detail");
  expect(opening.error).toBeUndefined();
  expect(root().issues.getIssueDetailById("under")?.parent_id).toBeNull();
  expect(detail().subIssues.subIssuesByIssueId("under")).toEqual([]);
});

it("a relation to a work item hidden with its former parent is not counted, until it is read again", async () => {
  nerveHolds[`${X}/relations`] = { data: [relationTo(issueOf("related")), relationTo(under)] };
  const relations = () => ({
    shown: shown().relations,
    count: detail().relation.getRelationCountByIssueId("x", { blocking: true }),
  });
  await settle(detail().relation.fetchRelations("ws", "A", "x"), "the relations");
  expect(relations()).toEqual({ shown: ["related", "under"], count: 2 });
  await deletedIssue(tab, "other");
  expect(relations()).toEqual({ shown: ["related"], count: 1 });
  await reads(listOf(), [moved]);
  expect(relations()).toEqual({ shown: ["related", "under"], count: 2 });
});

it("only a read sent after the deletion brings it back, not one sent before nor the answer to a write", async () => {
  const list = listOf();
  await reads(list, [other, under]);
  const early = root().captureRead();
  const renaming = await requestedIssue(
    tab.nerve,
    () => detail().issue.updateIssue("ws", "A", "under", { name: "Renamed" }),
    ["PATCH", "/api/v0/issues/under"]
  );
  await deletedIssue(tab, "other");
  root().issues.acceptRead(moved, early);
  expect(root().issues.getIssueById("under")).toBeUndefined();
  renaming.call.answer(
    json(200, { ...issueDetailOf("under"), parent_id: "other", name: "Renamed", updated_at: LATER })
  );
  expect((await settle(renaming.promise, "the write")).error).toBeUndefined();
  expect(root().issues.getIssueById("under")).toBeUndefined();
  await readsAgain(list, [{ ...moved, name: "Renamed", updated_at: "2026-10-30T00:00:00Z" }]);
  expect(listed(list)).toEqual({ total: 1, rows: ["Renamed"], stale: false });
});

it("a change confirmed while a sub-work item is hidden outlives an older read that brings it back", async () => {
  const list = listOf();
  await reads(list, [other, under]);
  const renaming = await requestedIssue(
    tab.nerve,
    () => detail().issue.updateIssue("ws", "A", "under", { name: "Renamed" }),
    ["PATCH", "/api/v0/issues/under"]
  );
  await deletedIssue(tab, "other");
  // nerve makes this read's answer before the change, and gives it after.
  const again = await requestedIssue(tab.nerve, () => wholeView(list).refreshStale(), ["GET", LIST]);
  renaming.call.answer(json(200, { ...issueDetailOf("under"), name: "Renamed", updated_at: "2026-10-30T00:00:00Z" }));
  expect((await settle(renaming.promise, "the write")).error).toBeUndefined();
  expect(root().issues.getIssueById("under")).toBeUndefined();
  again.call.answer(json(200, issuePageOf([moved])));
  expect((await settle(again.promise, "the list again")).error).toBeUndefined();
  expect(listed(list)).toEqual({ total: 1, rows: ["Renamed"], stale: false });
});

it.each(["the addition is out", "the parents are read again"])(
  "a sub-work item added is shown under its new parent though its former one is deleted while %s",
  async (moment) => {
    root().acceptListIssues([under], root().captureRead());
    nerveHolds["/api/v0/issues/other/activities"] = { data: [], next_cursor: null };
    await settle(detail().activity.fetchActivities("ws", "A", "other"), "the former parent's detail, open before");
    await open();
    const adding = await requestedIssue(
      tab.nerve,
      () => detail().subIssues.createSubIssues("ws", "A", "x", ["under"]),
      ["POST", `${X}/sub-issues`]
    );
    if (moment === "the addition is out") await deletedIssue(tab, "other");
    else parked.add(X);
    const added = { ...moved, parent_id: "x" };
    nerveHolds[`${X}/sub-issues`] = { data: [kept, child, added] };
    adding.call.answer(json(200, { data: [added] }));
    if (moment !== "the addition is out") {
      const former = () => tab.nerve.calls.find((call) => call.path === "/api/v0/issues/other");
      await until(() => tab.nerve.to(X).length === 1 && former() !== undefined, "the parents' reads");
      const read = former()!;
      await deletedIssue(tab, "other");
      read.answer(problem(404, "issue.not_found"));
      parked.clear();
      answerRead(tab.nerve.to(X)[0]!);
    }
    expect((await settle(adding.promise, "the addition")).error).toBeUndefined();
    expect(shown().children).toEqual(["kept", "child", "under"]);
    // No read would ever settle a record of the deleted one.
    expect(root().verification.isUnsettled("other")).toBe(false);
  }
);

it.each([
  {
    write: "a sub-work item added",
    of: "its former parent",
    send: () => detail().subIssues.createSubIssues("ws", "A", "x", ["under"]),
    endpoint: ["POST", `${X}/sub-issues`] as Endpoint,
    answer: { data: [{ ...moved, parent_id: "x" }] },
    follows: () => detail().subIssues,
  },
  {
    write: "a relation",
    of: "the other work item",
    send: () => detail().relation.createRelation("ws", "A", "x", "blocking", ["other"]),
    endpoint: ["POST", `${X}/relations`] as Endpoint,
    answer: { data: [relationTo(other)] },
    follows: () => detail().relation,
  },
])("the reads after $write, retried once $of is deleted, leave nothing of it to verify", async (target) => {
  root().acceptListIssues([under], root().captureRead());
  nerveHolds["/api/v0/issues/other"] = issueDetailOf("other");
  await open();
  const writing = await requestedIssue(tab.nerve, target.send as () => Promise<unknown>, target.endpoint);
  tab.nerve.respond = (call) => (call.path === X ? call.answer(problem(503, "server_busy")) : answerRead(call));
  writing.call.answer(json(200, target.answer));
  expect((await settle(writing.promise, "the write")).error).toBeUndefined();
  expect(target.follows().getError("x")).toMatchObject({ status: 503 });
  await deletedIssue(tab, "other");
  tab.nerve.respond = answerRead;
  expect((await settle<unknown>(target.follows().retry("ws", "A", "x"), "the retry")).error).toBeUndefined();
  expect(target.follows().getError("x")).toBeUndefined();
  expect(root().verification.isUnsettled("other")).toBe(false);
});

it("the peek goes with its work item, from wherever that is deleted, and stays at any other", async () => {
  const peekAt = (issueId: string) => detail().setPeekIssue({ workspaceSlug: "ws", projectId: "A", issueId });
  peekAt("loose");
  await deletedIssue(tab, "other");
  expect(detail().peekIssue?.issueId).toBe("loose");
  await deletedIssue(tab, "loose");
  expect(detail().peekIssue).toBeUndefined();
});

it("the peek stays at a work item whose deletion nerve refuses", async () => {
  detail().setPeekIssue({ workspaceSlug: "ws", projectId: "A", issueId: "loose" });
  const { call, promise } = await requestedIssue(
    tab.nerve,
    () => root().writes.deleteIssue("loose", root().scope("ws", "A")),
    ["DELETE", "/api/v0/issues/loose"]
  );
  const refused = expect(promise).rejects.toMatchObject({ status: 403 });
  call.answer(problem(403, "forbidden"));
  await refused;
  expect(detail().peekIssue?.issueId).toBe("loose");
});
