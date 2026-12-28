// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
// Which sections a work item's detail has under it: its files always, each other one once nerve has given that it has
// some. Stores and HTTP are real.
import { act } from "react";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { Issue } from "@nerve/api-client";
import { draw, names, takeDown } from "@/lib/fake-dom";
import { json } from "@/lib/auth/fake-nerve";
import { issueDetailOf, issueLinkOf, issueOf } from "@/store/issue/fake-issues";
import { issueStoreTab } from "@/store/issue/fake-issue-tab";
import { IssueDetailHost } from "../detail-host";
import { IssueDetailWidgetCollapsibles } from "./issue-detail-widget-collapsibles";
import { IssueDetailWidgets } from "./root";

let tab: Awaited<ReturnType<typeof issueStoreTab>>;
beforeEach(async () => {
  vi.useFakeTimers();
  tab = await issueStoreTab();
});
afterEach(async () => {
  await takeDown();
  tab.app.dispose();
});

/** The sections there are, each by what the button that opens it says is in it. */
const sections = () =>
  Object.fromEntries(
    names("button").flatMap((name) => {
      const [, section, inIt] =
        /^(content_files\.title|common\.(?:sub_work_items|relations|links))\D*(\d.*)/.exec(name) ?? [];
      return section ? [[section, inIt]] : [];
    })
  );
const NONE = { "content_files.title": "0" };
/** nerve gives the work item x with what it has of each. */
async function given(fields: Partial<Issue>, rows: Record<string, unknown[]> = {}) {
  tab.nerve.respond = (call) =>
    call.path === "/api/v0/issues/x"
      ? call.answer(json(200, { ...issueDetailOf("x"), ...fields }))
      : call.answer(json(200, { data: rows[call.path.split("/").at(-1)!] ?? [], next_cursor: null }));
  await act(async () => {
    const read = tab.app.issue.issueDetail.issue.fetchIssue("ws", "A", "x");
    await vi.advanceTimersByTimeAsync(100);
    await read;
  });
}

it("draws a section once it has some, and neither one not read nor one that has none", async () => {
  tab.app.issue.issues.acceptRead(issueDetailOf("x"), tab.app.issue.captureRead());
  await draw(
    <MemoryRouter>
      <IssueDetailHost workspaceSlug="ws" projectId="A" issueId="x">
        <IssueDetailWidgetCollapsibles workspaceSlug="ws" projectId="A" issueId="x" disabled={false} />
      </IssueDetailHost>
    </MemoryRouter>,
    tab.app
  );
  expect(sections(), "not read").toEqual(NONE);
  await given({});
  expect(sections(), "read, and none").toEqual(NONE);
  const related = { id: "r", relation_type: "blocking", issue: issueOf("other"), created_at: "2026-10-29T00:00:00Z" };
  await given(
    { sub_issues_count: 1, link_count: 1 },
    { "sub-issues": [{ ...issueOf("child"), parent_id: "x" }], relations: [related], links: [issueLinkOf("link", "x")] }
  );
  expect(sections()).toEqual({
    ...NONE,
    "common.sub_work_items": "0/1 common.done",
    "common.relations": "1",
    "common.links": "1",
  });
});

const detail = (id: string) => (
  <MemoryRouter>
    <IssueDetailHost workspaceSlug="ws" projectId="A" issueId={id}>
      <IssueDetailWidgets workspaceSlug="ws" projectId="A" issueId={id} disabled={false} />
    </IssueDetailHost>
  </MemoryRouter>
);
it("gives the focus of a section nowhere as the detail goes on to another work item, which has none", async () => {
  const { issue } = tab.app;
  const none = { data: [], next_cursor: null };
  tab.nerve.respond = (call) => {
    const isOfX = call.path.startsWith("/api/v0/issues/x");
    if (/^\/api\/v0\/issues\/[xy]$/.test(call.path))
      call.answer(json(200, isOfX ? { ...issueDetailOf("x"), link_count: 1 } : issueDetailOf("y")));
    else call.answer(json(200, isOfX && call.path.endsWith("/links") ? { data: [issueLinkOf("link", "x")] } : none));
  };
  await act(async () => {
    const reads = ["x", "y"].map((id) => issue.issueDetail.issue.fetchIssue("ws", "A", id));
    await vi.advanceTimersByTimeAsync(100);
    await Promise.all(reads);
  });
  await draw(detail("x"), tab.app);
  const link = document.querySelector<HTMLElement>("a[href]")!;
  link.focus();
  expect(document.activeElement).toBe(link);
  await draw(detail("y"), tab.app);
  expect(sections()).toEqual(NONE);
  expect(document.activeElement).toBe(document.body);
});
