// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
// The sub-work items in a work item's detail: the detail reads them as it opens, with the rest it shows; the section
// shows them once nerve has given them, or what was refused, with a retry, and asks for nothing by itself.
import { act } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { all, draw, host, press, settle, takeDown } from "@/lib/fake-dom";
import { json, problem } from "@/lib/auth/fake-nerve";
import { track, until } from "@/lib/auth/fake-time";
import { SessionChangedError } from "@/lib/auth/token-manager";
import { issueDetailOf } from "@/store/issue/fake-issues";
import { issueStoreTab } from "@/store/issue/fake-issue-tab";
import { IssueDetailHost } from "../../detail-host";
import { SubIssuesCollapsibleContent } from "./content";

vi.mock("./issues-list/root", () => ({ SubIssuesListRoot: () => "the children" }));
// neither is opened here
vi.mock("../../delete-issue-modal", () => ({ DeleteIssueModal: () => null }));
vi.mock("../../issue-modal/modal", () => ({ CreateUpdateIssueModal: () => null }));

let tab: Awaited<ReturnType<typeof issueStoreTab>>;
beforeEach(async () => {
  vi.useFakeTimers();
  tab = await issueStoreTab();
  tab.app.issue.issues.acceptRead(issueDetailOf("source"), tab.app.issue.captureRead());
  tab.nerve.respond = (call) => {
    if (call.path === "/api/v0/issues/source") call.answer(json(200, issueDetailOf("source")));
    else if (!call.path.endsWith("/sub-issues")) call.answer(json(200, { data: [], next_cursor: null }));
  };
});
afterEach(async () => {
  await takeDown();
  tab.app.dispose();
});

const reads = () => tab.nerve.to("/api/v0/issues/source/sub-issues");
const answer = (n: number, given: Response) => act(async () => reads()[n]!.answer(given));
/** The detail opens: all it shows is answered but the sub-work items, whose read is out. */
async function opened() {
  const before = reads().length;
  const loading = track(tab.app.issue.issueDetail.issue.fetchIssue("ws", "A", "source"));
  await act(async () => until(() => reads().length > before || loading.settled, "the detail's read of the children"));
  expect([loading.settled, reads().length]).toEqual([false, before + 1]);
  return loading;
}
/** Draws the section in its work item's detail, or the detail without it. */
const show = (section = true) =>
  draw(
    <IssueDetailHost workspaceSlug="ws" projectId="A" issueId="source">
      {section && (
        <SubIssuesCollapsibleContent workspaceSlug="ws" projectId="A" parentIssueId="source" disabled={false} />
      )}
    </IssueDetailHost>,
    tab.app
  );

it("a failed child read offers retry and displays the children after that read succeeds", async () => {
  const loading = await opened();
  await show();
  expect(reads(), "the section reads nothing itself").toHaveLength(1);
  await answer(0, problem(500, "unavailable"));
  await settle(20);
  expect(loading.error).toMatchObject({ status: 500 });
  expect(all("alert")).toHaveLength(1);
  expect(host.textContent).not.toContain("the children");
  await press("common.retry");
  await answer(1, json(200, { data: [{ ...issueDetailOf("target"), parent_id: "source" }] }));
  expect(all("alert")).toEqual([]);
  expect(host.textContent).toBe("the children");
  expect(reads()).toHaveLength(2);
});

it.each([
  ["the older one answered first", [0, 1], ["", "the children"]],
  ["the current one answered first", [1, 0], ["the children", "the children"]],
])("reopening a child tree follows the current detail read without restarting it, %s", async (_, order, shown) => {
  const stale = await opened();
  await show();
  expect(reads()).toHaveLength(1);
  await show(false);
  const current = await opened();
  await show();
  expect(reads()).toHaveLength(2);
  const seen: (string | null)[] = [];
  for (const n of order) {
    // oxlint-disable-next-line no-await-in-loop -- One is answered after the other.
    await answer(n, json(200, { data: [] }));
    seen.push(host.textContent);
  }
  expect(seen).toEqual(shown);
  await until(() => stale.settled && current.settled, "both reads");
  expect(stale.error).toBeInstanceOf(SessionChangedError);
  expect(current.error).toBeUndefined();
  expect(reads()).toHaveLength(2);
});
