/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
// Which answer about a work item the stores keep, and what a deletion takes with it.
import { expect, it } from "vitest";
import { issueDetailOf, issueOf, issuePageOf, requestedIssue } from "./fake-issues";
import { issueStoreTab, wholeView } from "./fake-issue-tab";
import { json, noContent, problem } from "@/lib/auth/fake-nerve";
import { until } from "@/lib/auth/fake-time";
import { IssueListBinding } from "./helpers/issue-list-binding";
import { tab, version, accept, list, load } from "./fake-moved-issue";

it("keeps the latest version nerve gave, whatever order the answers come in", () => {
  accept({ ...issueOf("x"), name: "new", updated_at: version(2) });
  accept({ ...issueOf("x"), name: "old", updated_at: version(1) });
  expect(tab.app.issue.issues.getIssueById("x")?.name).toBe("new");
});

it("a changed attachment count has the list it orders read again, no other, and survives a late old response", async () => {
  const before = { ...issueOf("x"), state_id: "A", attachment_count: 1, updated_at: version(1) };
  const page = { total: 1, groups: [{ key: "A", total: 1, data: [before], next_cursor: null }] };
  const inPlace = list();
  const byCount = new IssueListBinding(tab.app.issue, {
    ...inPlace.scope,
    scope: "project",
    projectID: "A",
    query: { group_by: "state_id", order_by: "-attachment_count" },
  });
  await load(inPlace, page);
  await load(byCount, page);
  const reading = await requestedIssue(tab.nerve, () => byCount.fetchFirst(), ["GET", "/api/v0/projects/A/issues"]);
  accept({ ...before, attachment_count: 3, updated_at: version(2) });
  reading.call.answer(json(200, page));
  await reading.promise;
  expect(tab.app.issue.issues.getIssueById("x")?.attachment_count).toBe(3);
  expect([wholeView(inPlace).due(), wholeView(byCount).due()]).toEqual([[], [{ group: "A" }]]);
});

it("keeps the description it has read as a list, which gives none, brings the work item again", () => {
  accept({ ...issueDetailOf("x"), updated_at: version(1) });
  accept({ ...issueOf("x"), name: "new", updated_at: version(2) });
  expect(tab.app.issue.issues.getIssueDetailById("x")?.description_html).toBe("<p>Server detail</p>");
  expect(tab.app.issue.issues.getIssueById("x")?.name).toBe("new");
});

it("takes no description from a work item's read older than the row it has", () => {
  accept({ ...issueOf("x"), name: "new", updated_at: version(2) });
  accept({ ...issueDetailOf("x"), name: "old", updated_at: version(1) });
  expect(tab.app.issue.issues.getIssueDetailById("x")).toBeUndefined();
  expect(tab.app.issue.issues.getIssueById("x")?.name).toBe("new");
});

it("refuses a read that another session's stores sent", async () => {
  const other = await issueStoreTab();
  tab.app.issue.acceptListIssues([issueDetailOf("x")], other.app.issue.captureRead());
  expect(tab.app.issue.issues.getIssueById("x")).toBeUndefined();
  other.app.dispose();
  accept(issueDetailOf("x"));
  expect(tab.app.issue.issues.getIssueById("x")?.id).toBe("x");
});

it("does not bring back a work item nerve has deleted, whatever is read late", async () => {
  const binding = list();
  await load(binding, issuePageOf([issueOf("x")]));
  const reading = await requestedIssue(tab.nerve, () => binding.fetchFirst(), ["GET", "/api/v0/projects/A/issues"]);
  const oldToken = tab.app.issue.captureRead();
  const deleting = await requestedIssue(
    tab.nerve,
    () => tab.app.issue.writes.deleteIssue("x", tab.app.issue.scope("ws", "A")),
    ["DELETE", "/api/v0/issues/x"]
  );
  deleting.call.answer(noContent());
  await deleting.promise;
  reading.call.answer(json(200, issuePageOf([issueOf("x")])));
  await reading.promise;
  tab.app.issue.acceptListIssues([issueDetailOf("x")], oldToken);
  accept({ ...issueDetailOf("x"), updated_at: version(9) });
  expect(tab.app.issue.issues.getIssueById("x")).toBeUndefined();
  expect(binding.group()?.rows).toEqual([]);
  expect(binding.group()?.total).toBe(0);
  await load(binding, issuePageOf([issueOf("x")]));
  expect(binding.group()?.rows).toEqual([]);
  expect(binding.group()?.total).toBe(0);
});

it("keeps a work item whose deletion nerve refuses, and has an archived one back once it is restored", async () => {
  accept(issueDetailOf("x"));
  const scope = tab.app.issue.scope("ws", "A");
  const deleting = await requestedIssue(tab.nerve, () => tab.app.issue.writes.deleteIssue("x", scope), [
    "DELETE",
    "/api/v0/issues/x",
  ]);
  const refused = expect(deleting.promise).rejects.toMatchObject({ status: 403 });
  deleting.call.answer(problem(403, "forbidden"));
  await refused;
  expect(tab.app.issue.issues.getIssueById("x")?.id).toBe("x");
  const archiving = await requestedIssue(tab.nerve, () => tab.app.issue.writes.archiveIssue("x", scope), [
    "POST",
    "/api/v0/issues/x/archive",
  ]);
  archiving.call.answer(
    json(200, { ...issueDetailOf("x"), archived_at: "2026-10-29T00:00:00Z", updated_at: version(2) })
  );
  await archiving.promise;
  const restoring = await requestedIssue(tab.nerve, () => tab.app.issue.writes.unarchiveIssue("x", scope), [
    "POST",
    "/api/v0/issues/x/unarchive",
  ]);
  restoring.call.answer(json(200, { ...issueDetailOf("x"), updated_at: version(3) }));
  await restoring.promise;
  expect(tab.app.issue.issues.getIssueById("x")?.archived_at).toBeNull();
});

it("drops the sub-work items it knows with their parent, and the member's page with them", async () => {
  accept(issueOf("parent"));
  accept({ ...issueOf("child"), parent_id: "parent" });
  const binding = new IssueListBinding(tab.app.issue, {
    scope: "member",
    workspaceSlug: "ws",
    workspaceID: "id-ws",
    userID: "actor",
    query: { relation: "created" },
  });
  const reading = await requestedIssue(tab.nerve, () => binding.fetchFirst(), [
    "GET",
    "/api/v0/workspaces/ws/members/actor/issues",
  ]);
  const deleting = await requestedIssue(
    tab.nerve,
    () => tab.app.issue.writes.deleteIssue("parent", tab.app.issue.scope("ws", "A")),
    ["DELETE", "/api/v0/issues/parent"]
  );
  deleting.call.answer(noContent());
  await deleting.promise;
  reading.call.answer(json(200, issuePageOf([issueOf("unknown"), issueOf("other", "B")])));
  await until(() => tab.nerve.calls.length === 3 || reading.result.settled, "the page sent again");
  expect(binding.reconciled.value).toBeUndefined();
  tab.nerve.calls[2]!.answer(json(200, issuePageOf([])));
  expect((await reading.promise)?.total).toBe(0);
  expect(tab.app.issue.issues.getIssueById("child")).toBeUndefined();
  expect(tab.app.issue.issues.getIssueById("unknown")).toBeUndefined();
});

it("keeps a work item whose deletion was cut by a change of session", async () => {
  accept(issueDetailOf("x"));
  const deleting = await requestedIssue(
    tab.nerve,
    () => tab.app.issue.writes.deleteIssue("x", tab.app.issue.scope("ws", "A")),
    ["DELETE", "/api/v0/issues/x"]
  );
  tab.app.dispose();
  const refused = expect(deleting.promise).rejects.toBeDefined();
  deleting.call.answer(noContent());
  await refused;
  expect(tab.app.issue.issues.held("x")).not.toBeNull();
  expect(tab.nerve.calls).toHaveLength(1);
});
