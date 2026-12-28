// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
// The sub-work items in a work item's detail, given by nerve, once what is read after a change of them fails: they stay,
// with what was refused and a retry of the reads alone. Stores and HTTP are real.
import { act } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { all, draw, host, press, takeDown } from "@/lib/fake-dom";
import { answered, json, problem } from "@/lib/auth/fake-nerve";
import { issueDetailOf } from "@/store/issue/fake-issues";
import { issueStoreTab } from "@/store/issue/fake-issue-tab";
import { IssueDetailHost } from "../../detail-host";
import { SubIssuesCollapsibleContent } from "./content";

vi.mock("./issues-list/root", () => ({ SubIssuesListRoot: () => <p>the children</p> }));
// neither is opened here
vi.mock("../../delete-issue-modal", () => ({ DeleteIssueModal: () => null }));
vi.mock("../../issue-modal/modal", () => ({ CreateUpdateIssueModal: () => null }));

let tab: Awaited<ReturnType<typeof issueStoreTab>>;
beforeEach(async () => {
  vi.useFakeTimers();
  tab = await issueStoreTab();
});
afterEach(async () => {
  await takeDown();
  tab.app.dispose();
});

it("keeps them as the parent one of them was taken from cannot be read again, and reads it on a retry", async () => {
  const { issue } = tab.app;
  const { subIssues } = issue.issueDetail;
  const moved = { ...issueDetailOf("moved"), parent_id: "before" };
  for (const held of [issueDetailOf("source"), issueDetailOf("before"), moved])
    issue.issues.acceptRead(held, issue.captureRead());
  const CHILDREN = "/api/v0/issues/source/sub-issues";
  await answered(
    tab.nerve,
    () => tab.app.state.fetchProjectStates("A"),
    ["GET", "/api/v0/projects/A/states"],
    { data: [] },
    "the states"
  );
  await answered(
    tab.nerve,
    () => subIssues.fetchSubIssues("ws", "A", "source"),
    ["GET", CHILDREN],
    { data: [] },
    "none"
  );
  let refuses = true;
  tab.nerve.respond = (call) => {
    if (call.method === "POST") call.answer(json(200, { data: [{ ...moved, parent_id: "source" }] }));
    else if (call.path === "/api/v0/issues/source")
      call.answer(json(200, { ...issueDetailOf("source"), sub_issues_count: 1 }));
    else if (call.path === "/api/v0/issues/before")
      call.answer(refuses ? problem(503, "server_busy") : json(200, issueDetailOf("before")));
    else call.answer(json(200, { data: [], next_cursor: null }));
  };
  await draw(
    <IssueDetailHost workspaceSlug="ws" projectId="A" issueId="source">
      <SubIssuesCollapsibleContent workspaceSlug="ws" projectId="A" parentIssueId="source" disabled={false} />
    </IssueDetailHost>,
    tab.app
  );
  await act(async () => {
    const adding = subIssues.createSubIssues("ws", "A", "source", ["moved"]);
    await vi.advanceTimersByTimeAsync(100);
    await adding;
  });
  expect(all("alert").map(({ textContent }) => textContent)).toEqual(["errors.server_busy common.retry"]);
  expect(host.querySelector("p")?.textContent).toBe("the children");

  refuses = false;
  await press("common.retry");
  expect(all("alert")).toEqual([]);
  expect(tab.nerve.to(CHILDREN).filter(({ method }) => method === "POST")).toHaveLength(1);
});
