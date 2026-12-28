// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { beforeEach, expect, it, vi } from "vitest";
import { MemoryRouter, Route, Routes } from "react-router";
import { draw, host, rest } from "@/lib/fake-dom";
import { listIssue } from "@/store/issue/fake-issues";
import { issueStoreTab } from "@/store/issue/fake-issue-tab";
import { RowAttachments, RowLinks, RowSubWorkItems } from "./row-counts";

beforeEach(() => {
  vi.useFakeTimers();
});

it.each([
  { what: "sub-work items", Count: RowSubWorkItems, says: "common.sub_work_items: 2" },
  { what: "links", Count: RowLinks, says: "common.links: 3" },
  { what: "files", Count: RowAttachments, says: "content_files.title: 4" },
])("the count of $what says what it counts as the pointer rests on it", async ({ Count, says }) => {
  const tab = await issueStoreTab();
  const issue = listIssue("a", 1, { sub_issues_count: 2, link_count: 3, attachment_count: 4 });
  const counts = { issue, shown: {}, disabled: false, send: vi.fn(), change: vi.fn() };
  await draw(
    <MemoryRouter initialEntries={["/ws"]}>
      <Routes>
        <Route path="/:workspaceSlug" element={<Count {...counts} />} />
      </Routes>
    </MemoryRouter>,
    tab.app
  );
  await rest(host.firstElementChild);
  expect(document.querySelector('[role="tooltip"]')?.textContent).toBe(says);
});
