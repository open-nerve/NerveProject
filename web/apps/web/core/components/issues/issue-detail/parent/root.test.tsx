// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
// The line above a work item's detail that names its parent and leads to it, the parent being whatever the tab now holds
// of it. The line and the stores are real.
import { act } from "react";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { IssueDetail } from "@nerve/api-client";
import type { RootStore } from "@/store/root.store";
import { issueDetailOf } from "@/store/issue/fake-issues";
import { issueSelectionTab } from "@/components/core/modals/fake-issue-selection";
import { useIssueOperations } from "../use-issue-operations";
import { IssueParentDetail } from "./root";

const bound = vi.hoisted(() => ({ app: undefined as RootStore | undefined }));
vi.mock("@/hooks/store/store-context", async () => ({
  get rootStore() {
    return bound.app;
  },
  StoreContext: (await import("react")).createContext<RootStore | undefined>(undefined),
}));
vi.mock("@/lib/auth/api-client", () => ({ tokenManager: { state: { loginId: "one" } }, publicClient: {} }));
vi.mock("@nerve/i18n", () => import("@/lib/fake-i18n"));
vi.mock("@nerve/propel/toast", () => import("@/lib/fake-toast"));

const parent = { ...issueDetailOf("whole"), name: "The whole", sequence_id: 7 };
const child = { ...issueDetailOf("part"), name: "A part", sequence_id: 8, parent_id: "whole" };
let tab: Awaited<ReturnType<typeof issueSelectionTab>>;
beforeEach(async () => {
  tab = await issueSelectionTab();
  bound.app = tab.app;
  hold(child);
});
afterEach(async () => tab.close());
const hold = (issue: IssueDetail) => tab.app.issue.issues.acceptRead(issue, tab.app.issue.captureRead());
function Line({ issue }: { issue: IssueDetail }) {
  const issueOperations = useIssueOperations("ws", "A", issue.id);
  return (
    <IssueParentDetail
      workspaceSlug="ws"
      projectId="A"
      issueId={issue.id}
      issue={issue}
      issueOperations={issueOperations}
      disabled={false}
    />
  );
}
const show = (issue: IssueDetail) =>
  tab.render(
    <MemoryRouter>
      <Line issue={issue} />
    </MemoryRouter>
  );
/** The parent named, and where its name leads to. */
const named = () => [...document.querySelectorAll("a")].map((link) => [link.textContent, link.getAttribute("href")]);

it("names the parent as the tab now holds it, and leads to it", async () => {
  hold(parent);
  await show(child);
  expect(named()).toEqual([["A-7The whole", "/ws/browse/A-7"]]);
  await act(async () => hold({ ...parent, name: "The whole of it", updated_at: "2026-10-30T00:00:00Z" }));
  expect(named()).toEqual([["A-7The whole of it", "/ws/browse/A-7"]]);
});

it("names no parent before the tab has read it, nor for a work item that has none", async () => {
  await show(child);
  expect(named()).toEqual([]);
  await act(async () => hold(parent));
  expect(named()).toEqual([["A-7The whole", "/ws/browse/A-7"]]);
  await show({ ...child, parent_id: null });
  expect(named()).toEqual([]);
});
