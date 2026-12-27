/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
// The work items read that nobody needs are let go of once many more have been read, and read again as if never read.
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { autorun } from "mobx";
import type { Issue } from "@nerve/api-client";
import { json, problem } from "@/lib/auth/fake-nerve";
import { until } from "@/lib/auth/fake-time";
import { stateOf } from "@/store/project/fake-projects";
import {
  deletedIssue,
  issueCommentOf,
  issueDetailOf,
  issueOf,
  issuePageOf,
  issueStoreTab,
  requestedIssue,
} from "./fake-issues";
import { IssueListBinding } from "./helpers/issue-list-binding";

vi.stubGlobal("localStorage", { getItem: () => null, setItem: () => {}, removeItem: () => {} });
vi.mock("@/lib/auth/api-client", () => ({ tokenManager: {}, publicClient: {} }));
vi.mock("@/hooks/store/store-context", () => ({ rootStore: undefined }));
let tab: Awaited<ReturnType<typeof issueStoreTab>>;
beforeEach(async () => {
  vi.useFakeTimers();
  tab = await issueStoreTab();
});
afterEach(() => {
  tab.app.dispose();
  vi.useRealTimers();
});
const root = () => tab.app.issue;
const accept = (...issues: Issue[]) => root().acceptListIssues(issues, root().captureRead());
let read = 0;
/** As many more work items as given are read, of which no list has a row; then the read's turn ends. */
async function more(count: number) {
  accept(...Array.from({ length: count }, () => ({ ...issueOf(`more ${++read}`), sequence_id: read })));
  await vi.advanceTimersByTimeAsync(0);
}
const holds = (id: string) => root().issues.held(id) !== undefined;
/** The work item opened as its page opens it, nerve answering what it reads. */
async function opened(id: string, issues: readonly Issue[], relation?: Issue) {
  tab.nerve.respond = (call) => {
    const { path } = call;
    const of = issues.find((issue) => path.startsWith(`/api/v0/issues/${issue.id}`));
    if (path.endsWith("/states"))
      call.answer(json(200, { data: [{ ...stateOf(tab.project, "Todo", "unstarted", 1000), id: "state" }] }));
    else if (!of) call.answer(json(200, { data: [], next_cursor: null }));
    else if (path === `/api/v0/issues/${of.id}`) call.answer(json(200, { ...issueDetailOf(of.id), ...of }));
    else if (path.endsWith("/sub-issues"))
      call.answer(json(200, { data: issues.filter((issue) => issue.parent_id === of.id) }));
    else if (path.endsWith("/comments"))
      call.answer(json(200, { data: [issueCommentOf(`comment of ${of.id}`, of.id)], next_cursor: null }));
    else if (path.endsWith("/relations") && of.id === id && relation)
      call.answer(json(200, { data: [{ id: "relation", relation_type: "relates_to", issue: relation }] }));
    else call.answer(json(200, { data: [], next_cursor: null }));
  };
  const answer = await root().issueDetail.fetchIssue("ws", "A", id);
  tab.nerve.respond = undefined;
  return answer;
}

it("lets go of the work items nobody needs once a thousand more have been read, but for the last thousand", async () => {
  accept(issueOf("first"));
  await more(1999);
  expect(root().issues.size).toBe(2000);
  expect(holds("first")).toBe(true);
  await more(1);
  expect(holds("first")).toBe(false);
  expect(root().issues.size).toBe(1000);
  expect(holds(`more ${read}`), "the last read").toBe(true);
  expect(holds(`more ${read - 1000}`), "the last let go of").toBe(false);
  await more(1000);
  expect(root().issues.size, "not a thousand more").toBe(2000);
  await more(1);
  expect(root().issues.size).toBe(1000);
});

it("goes on holding what a list kept shows, what is on the page, and what is being read", async () => {
  const list = new IssueListBinding(root(), {
    scope: "project",
    workspaceSlug: "ws",
    workspaceID: "id-ws",
    projectID: "A",
    query: { order_by: "sort_order" },
  });
  const first = await requestedIssue(tab.nerve, list.fetchFirst, ["GET", "/api/v0/projects/A/issues"]);
  first.call.answer(json(200, issuePageOf([issueOf("listed")])));
  await first.promise;
  accept(issueOf("shown"), issueOf("unread"), issueOf("reading"), issueOf("neither"));
  const names: (string | undefined)[] = [];
  const page = autorun(() => names.push(root().issueDetail.issue.getIssueById("shown")?.name));
  const refused = await requestedIssue(tab.nerve, () => root().issues.refreshAuthoritative("unread"), [
    "GET",
    "/api/v0/issues/unread",
  ]);
  refused.call.answer(problem(500, "internal"));
  await expect(refused.promise).rejects.toThrow();
  const reading = await requestedIssue(tab.nerve, () => root().issueDetail.fetchLinks("ws", "A", "reading"), [
    "GET",
    "/api/v0/issues/reading/links",
  ]);
  await more(2000);
  const kept = ["listed", "shown", "unread", "reading"];
  expect([...kept, "neither"].filter(holds)).toEqual(kept);
  reading.call.answer(json(200, { data: [] }));
  await reading.promise;
  expect(names).toEqual(["shown"]);
  page();
  list.release();
  await more(1001);
  expect(kept.filter(holds)).toEqual(["unread"]);
});

it("lets go of what hangs on a work item with it, and reads all of it again", async () => {
  const [whole, part] = [issueOf("whole"), { ...issueOf("part"), parent_id: "whole" }];
  const { subIssues, comment, relation } = root().issueDetail;
  const everything = () => ({
    parts: subIssues.subIssuesByIssueId("whole"),
    comments: comment.getCommentsByIssueId("whole"),
    relations: relation.getRelationRows("whole")?.map((row) => row.targetId),
  });
  await opened("whole", [{ ...whole, sub_issues_count: 1 }, part], issueOf("other"));
  subIssues.setSubIssueHelpers("whole", "issue_visibility", "part");
  const all = everything();
  expect(all).toEqual({ parts: ["part"], comments: ["comment of whole"], relations: ["other"] });
  await more(2000);
  expect(["whole", "part", "other"].filter(holds)).toEqual([]);
  expect(everything()).toEqual({ parts: undefined, comments: undefined, relations: undefined });
  expect(subIssues.subIssueHelpersByIssueId("whole").issue_visibility, "what it was opened to show").toEqual([]);
  expect(root().resourcesByIssue().size).toBe(0);
  const again = await opened("whole", [{ ...whole, sub_issues_count: 1 }, part], issueOf("other"));
  expect(again?.id).toBe("whole");
  expect(everything()).toEqual(all);
});

it("goes on holding all that an opened work item shows, as long as that is held", async () => {
  const [parent, whole] = [issueOf("parent"), { ...issueOf("whole"), parent_id: "parent", sub_issues_count: 1 }];
  const part = { ...issueOf("part"), parent_id: "whole" };
  await opened("whole", [parent, whole, part], issueOf("other"));
  const page = autorun(() => root().issueDetail.issue.getIssueById("whole"));
  await more(2000);
  expect(["parent", "whole", "part", "other"].filter(holds)).toEqual(["parent", "whole", "part", "other"]);
  expect(root().issueDetail.comment.getCommentsByIssueId("whole")).toEqual(["comment of whole"]);
  page();
  await more(1001);
  expect(["parent", "whole", "part", "other"].filter(holds)).toEqual([]);
});

it("lets go of none while a change is on its way", async () => {
  accept(issueOf("changed"));
  const change = await requestedIssue(
    tab.nerve,
    () => root().issueDetail.updateIssue("ws", "A", "changed", { name: "Changed" }),
    ["PATCH", "/api/v0/issues/changed"]
  );
  await more(2500);
  expect(holds("changed")).toBe(true);
  change.call.answer(json(200, { ...issueDetailOf("changed"), name: "Changed", updated_at: "2026-10-29T00:00:00Z" }));
  await change.promise;
  expect(root().issues.getIssueById("changed")?.name).toBe("Changed");
  await more(1);
  expect(root().issues.size, "looked at with the next read").toBe(1000);
});

it("never forgets that a work item was deleted", async () => {
  accept(issueOf("gone"));
  await deletedIssue(tab, "gone");
  await more(2500);
  await until(() => root().issues.size < 1100, "the others let go of");
  expect(root().issues.isGone("gone")).toBe(true);
  accept(issueOf("gone"));
  expect(root().issues.getIssueById("gone")).toBeUndefined();
});

it("finds a work item let go of by its identifier no more", async () => {
  accept({ ...issueOf("named"), sequence_id: 90000 });
  const identifier = Object.keys(root().issues.issuesIdentifierMap)[0]!;
  expect(root().issues.getIssueIdByIdentifier(identifier)).toBe("named");
  await more(2000);
  expect(root().issues.getIssueIdByIdentifier(identifier)).toBeUndefined();
});
