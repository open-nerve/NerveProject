// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { act } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { RootStore } from "@/store/root.store";
import { IssueDetailModals } from "@/store/issue/issue-details/modals";
import { IssueDetailModalContext } from "@/hooks/store/use-issue-detail";
import { issueDetailOf, issueOf } from "@/store/issue/fake-issues";
import { json, problem } from "@/lib/auth/fake-nerve";
import { toasts } from "@/lib/fake-toast";
import { issueSelectionTab, clickSelection, selectionButton } from "@/components/core/modals/fake-issue-selection";
import { IssueDetailWidgetModals } from "./issue-detail-widget-modals";
vi.mock("@nerve/i18n", () => import("@/lib/fake-i18n-values"));
vi.mock("@nerve/propel/toast", () => import("@/lib/fake-toast"));
vi.mock("@/lib/auth/api-client", () => ({ tokenManager: { state: { loginId: "one" } }, publicClient: {} }));
vi.mock("@/lib/store-context", async () => ({
  rootStore: undefined,
  StoreContext: (await import("react")).createContext<RootStore | undefined>(undefined),
}));
// These independent dialogs are closed in every selection scenario.
vi.mock("../issue-modal/modal", () => ({ CreateUpdateIssueModal: () => null }));
vi.mock("../issue-detail/links/create-update-link-modal", () => ({ IssueLinkCreateUpdateModal: () => null }));
let tab: Awaited<ReturnType<typeof issueSelectionTab>>;
let modals: IssueDetailModals;
beforeEach(async () => {
  tab = await issueSelectionTab();
  modals = new IssueDetailModals(() => {});
  modals.activate();
});
afterEach(async () => tab.close());
/** Opens the dialog that adds existing work items to one, as its sub-work items or as related ones; gives that one. */
async function opened(mode: "sub_issue" | "relation") {
  if (mode === "sub_issue") {
    modals.setIssueCrudOperationState({
      create: { toggle: false, parentIssueId: undefined },
      existing: { toggle: true, parentIssueId: "parent" },
    });
    modals.toggleSubIssuesModal("parent");
  } else {
    modals.setRelationKey("blocked_by");
    modals.toggleRelationModal("source", "blocked_by");
  }
  await tab.render(
    <IssueDetailModalContext.Provider value={modals}>
      <IssueDetailWidgetModals workspaceSlug="ws" projectId="A" issueId="source" />
    </IssueDetailModalContext.Provider>
  );
  return mode === "sub_issue" ? "parent" : "source";
}
it.each(["sub_issue", "relation"] as const)(
  "uses the native %s query and atomic batch confirmation, including a failed followup read",
  async (mode) => {
    const source = await opened(mode);
    expect(tab.searches()).toHaveLength(1);
    expect(tab.searches()[0]!.query).toEqual({ for: mode, issue_id: source, project_id: "A" });
    if (mode === "relation") {
      await clickSelection('[role="switch"]');
      expect(tab.searches()[1]!.query).toEqual({ for: "relation", issue_id: "source" });
    }
    const selected = issueOf("selected");
    await act(async () =>
      tab
        .searches()
        .at(-1)!
        .answer(json(200, { data: [selected] }))
    );
    await clickSelection('[role="option"]');
    await act(async () => selectionButton("issue.select.add_selected").click());
    const path = `/api/v0/issues/${source}/${mode === "sub_issue" ? "sub-issues" : "relations"}`;
    const writes = () => tab.nerve.to(path).filter((call) => call.method === "POST");
    expect(writes()).toHaveLength(1);
    expect(writes()[0]!.body).toEqual(
      mode === "sub_issue" ? { sub_issue_ids: ["selected"] } : { relation_type: "blocked_by", issue_ids: ["selected"] }
    );
    await act(async () => writes()[0]!.answer(problem(422, "validation_failed")));
    expect(selectionButton("issue.select.add_selected").disabled).toBe(false);
    const directory = tab.nerve.respond;
    tab.nerve.respond = (call) => {
      if (call.method === "GET" && /^\/api\/v0\/issues\/[^/]+$/.test(call.path))
        call.answer(problem(503, "server_busy"));
      else directory?.(call);
    };
    await act(async () => selectionButton("issue.select.add_selected").click());
    expect(writes()).toHaveLength(2);
    await act(async () =>
      writes()[1]!.answer(
        json(mode === "sub_issue" ? 200 : 201, {
          data:
            mode === "sub_issue"
              ? [{ ...selected, parent_id: "parent" }]
              : [{ id: "relation", relation_type: "blocked_by", issue: selected, created_at: selected.created_at }],
        })
      )
    );
    await act(async () => vi.advanceTimersByTimeAsync(300));
    expect(document.querySelector('[role="dialog"]')).toBeNull();
    expect(writes()).toHaveLength(2);
    const root = tab.app.issue.issueDetail;
    if (mode === "sub_issue") expect(root.subIssues.subIssuesByIssueId("parent")).toEqual(["selected"]);
    else
      expect(root.relation.getRelationRows("source")).toEqual([
        { relationId: "relation", type: "blocked_by", targetId: "selected" },
      ]);
  }
);

it.each(["sub_issue", "relation"] as const)(
  "names the work item that the chosen were to join as a %s, refused once the dialog is closed",
  async (mode) => {
    toasts.length = 0;
    const { issues } = tab.app.issue;
    const numbers = { parent: 4, source: 5 };
    for (const [id, sequence_id] of Object.entries(numbers))
      issues.acceptRead({ ...issueDetailOf(id), sequence_id }, tab.app.issue.captureRead());
    const source = await opened(mode);
    await act(async () =>
      tab
        .searches()
        .at(-1)!
        .answer(json(200, { data: [issueOf("selected")] }))
    );
    await clickSelection('[role="option"]');
    await act(async () => selectionButton("issue.select.add_selected").click());
    const write = tab.nerve.calls.find((call) => call.method === "POST");
    await act(async () => selectionButton("common.cancel").click());
    expect(document.querySelector('[role="dialog"]')).toBeNull();
    await act(async () => write!.answer(problem(503, "server_busy")));
    await act(async () => vi.advanceTimersByTimeAsync(300));
    expect(toasts).toEqual([
      {
        type: "error",
        title: `content_files.input.not_saved.change A-${numbers[source]}`,
        message: "errors.server_busy",
      },
    ]);
  }
);
