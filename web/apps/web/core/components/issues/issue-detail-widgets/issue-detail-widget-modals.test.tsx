// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { act } from "react";
import { observer } from "mobx-react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { button, get, press, type } from "@/lib/fake-dom";
import { IssueDetailModals } from "@/hooks/issue-detail/detail-modals";
import { IssueDetailModalContext, useIssueDetailModals } from "@/hooks/store/use-issue-detail";
import { issueDetailOf, issueLinkOf, issueOf } from "@/store/issue/fake-issues";
import { json, problem } from "@/lib/auth/fake-nerve";
import { toasts } from "@/lib/fake-toast";
import { issueSelectionTab, clickSelection } from "@/components/core/modals/fake-issue-selection";
import { GuardedPage } from "@/components/common/fake-held-input";
import { IssueDetailHost } from "../detail-host";
import { IssueDetailWidgetActionButtons } from "./action-buttons";
import { IssueDetailWidgetModals } from "./issue-detail-widget-modals";
import { IssueLinksCollapsibleContent } from "./links/content";
vi.mock("@nerve/i18n", () => import("@/lib/fake-i18n-values"));
// The whole work item's form, whose tests are its own: which work item the new one goes under, and its closing.
vi.mock("../issue-modal/modal", () => ({
  CreateUpdateIssueModal: ({ data, onClose }: { data: { parent_id: string }; onClose: () => void }) => (
    <div role="dialog">
      <p>a new one under {data.parent_id}</p>
      <button onClick={onClose}>common.cancel</button>
    </div>
  ),
}));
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
    modals.openSubIssueDialog("existing", "parent");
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
    await act(async () => button("issue.select.add_selected").click());
    const path = `/api/v0/issues/${source}/${mode === "sub_issue" ? "sub-issues" : "relations"}`;
    const writes = () => tab.nerve.to(path).filter((call) => call.method === "POST");
    expect(writes()).toHaveLength(1);
    expect(writes()[0]!.body).toEqual(
      mode === "sub_issue" ? { sub_issue_ids: ["selected"] } : { relation_type: "blocked_by", issue_ids: ["selected"] }
    );
    await act(async () => writes()[0]!.answer(problem(422, "validation_failed")));
    expect(button("issue.select.add_selected").disabled).toBe(false);
    const directory = tab.nerve.respond;
    tab.nerve.respond = (call) => {
      if (call.method === "GET" && /^\/api\/v0\/issues\/[^/]+$/.test(call.path))
        call.answer(problem(503, "server_busy"));
      else directory?.(call);
    };
    await act(async () => button("issue.select.add_selected").click());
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
    await act(async () => button("issue.select.add_selected").click());
    const write = tab.nerve.calls.find((call) => call.method === "POST");
    await act(async () => button("common.cancel").click());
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

/** What the page around hears: a peek stays while one of its dialogs is open, and closes on Escape once none is. */
const Around = observer(() => <output>{useIssueDetailModals().isAnyModalOpen ? "a dialog is open" : "none"}</output>);
const heard = () => document.querySelector("output")?.textContent;
const dialogs = () => document.querySelectorAll('[role="dialog"]').length;
/** The address of the link's form, its first field. */
const url = () => document.querySelector<HTMLInputElement>('[role="dialog"] input')!;

describe("the buttons under a work item", () => {
  beforeEach(async () => {
    tab.app.issue.issues.acceptRead(issueDetailOf("source"), tab.app.issue.captureRead());
    await tab.render(
      <GuardedPage at="/ws">
        <IssueDetailHost workspaceSlug="ws" projectId="A" issueId="source">
          <IssueDetailWidgetActionButtons issueId="source" />
          <IssueDetailWidgetModals workspaceSlug="ws" projectId="A" issueId="source" />
          <IssueLinksCollapsibleContent workspaceSlug="ws" projectId="A" issueId="source" disabled={false} active />
          <Around />
        </IssueDetailHost>
      </GuardedPage>
    );
  });
  const add = (what: "sub_issue" | "relation" | "link") =>
    press(document.querySelector<HTMLElement>(`button[aria-label="issue.add.${what}"]`));
  const choose = (text: string) =>
    press([...document.querySelectorAll<HTMLElement>('[role="menuitem"]')].find((item) => item.textContent === text));
  const cancel = () => press("common.cancel");

  it("open the form of a new sub-work item under it, and again once it was closed", async () => {
    const openAndClose = async () => {
      await add("sub_issue");
      await choose("common.create_new");
      expect(document.querySelector('[role="dialog"]')?.textContent).toContain("a new one under source");
      expect(heard()).toBe("a dialog is open");
      await cancel();
      expect([dialogs(), heard()]).toEqual([0, "none"]);
    };
    await openAndClose();
    await openAndClose();
  });

  it("open the search of work items to put under it", async () => {
    await add("sub_issue");
    await choose("common.add_existing");
    expect([dialogs(), tab.searches().at(-1)?.query]).toEqual([
      1,
      { for: "sub_issue", issue_id: "source", project_id: "A" },
    ]);
    await cancel();
    expect(dialogs()).toBe(0);
  });

  it("relate it by the kind chosen last, one closed without a choice being none", async () => {
    await add("relation");
    await choose("issue.relation.blocking");
    expect([dialogs(), heard()]).toEqual([1, "a dialog is open"]);
    await cancel();
    expect([dialogs(), heard()]).toEqual([0, "none"]);
    await add("relation");
    await choose("issue.relation.duplicate");
    await act(async () =>
      tab
        .searches()
        .at(-1)!
        .answer(json(200, { data: [issueOf("other")] }))
    );
    await clickSelection('[role="option"]');
    await press("issue.select.add_selected");
    expect(tab.nerve.calls.filter((call) => call.method === "POST").map(({ path, body }) => [path, body])).toEqual([
      ["/api/v0/issues/source/relations", { relation_type: "duplicate", issue_ids: ["other"] }],
    ]);
  });

  it("open the form of a link, empty after one there is was edited", async () => {
    const kept = { ...issueLinkOf("kept"), issue_id: "source", title: "Docs", url: "https://kept.test/" };
    await act(async () => {
      const read = tab.app.issue.issueDetail.link.fetchLinks("ws", "A", "source");
      await vi.advanceTimersByTimeAsync(0);
      tab.nerve.to("/api/v0/issues/source/links")[0]!.answer(json(200, { data: [kept] }));
      await read;
    });
    await press("common.item_options Docs");
    await press(get("menuitem", "common.actions.edit"));
    expect(url().value).toBe(kept.url);
    await cancel();
    await add("link");
    expect([dialogs(), url().value]).toEqual([1, ""]);
  });

  it("open the form of a link, empty each time", async () => {
    await add("link");
    await type(url(), "https://example.com");
    expect(heard()).toBe("a dialog is open");
    await cancel();
    expect([dialogs(), heard()]).toEqual([0, "none"]);
    await add("link");
    expect([dialogs(), url().value]).toEqual([1, ""]);
  });
});
