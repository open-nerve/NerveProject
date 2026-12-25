// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
// A work item's due date turns red as its day comes, the page open since the day before, wherever it is shown beside the
// lists' own rows (issue-layouts/roots/drawn-again.test.tsx). The parts, their controls and the stores are real.
import { act, type ReactNode } from "react";
import { MemoryRouter } from "react-router";
import { SWRConfig } from "swr";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { RootStore } from "@/store/root.store";
import { IssueDetailModals } from "@/store/issue/issue-details/modals";
import { IssueDetailModalContext } from "@/hooks/store/use-issue-detail";
import { draftOf, issueDetailOf } from "@/store/issue/fake-issues";
import { issueSelectionTab } from "@/components/core/modals/fake-issue-selection";
import { IssueDetailsSidebar } from "./issue-detail/sidebar";
import { useIssueOperations } from "./issue-detail/use-issue-operations";
import { SubIssuesListItemProperties } from "./issue-detail-widgets/sub-issues/issues-list/properties";
import { IssueProperties } from "./issue-layouts/properties/all-properties";
import { PeekOverviewProperties } from "./peek-overview/properties";
import { WorkItemPreviewCard } from "./preview-card";
import { DraftIssueProperties } from "./workspace-draft/draft-issue-properties";

const bound = vi.hoisted(() => ({ app: undefined as RootStore | undefined }));
vi.mock("@/lib/store-context", async () => ({
  get rootStore() {
    return bound.app;
  },
  StoreContext: (await import("react")).createContext<RootStore | undefined>(undefined),
}));
vi.mock("@/lib/auth/api-client", () => ({ tokenManager: { state: { loginId: "one" } }, publicClient: {} }));
vi.mock("@/lib/auth/use-session", () => ({ useSession: () => ({ status: "signed-in", loginId: "one" }) }));
vi.mock("@nerve/i18n", () => import("@/lib/fake-i18n"));
vi.mock("@nerve/propel/toast", () => import("@/lib/fake-toast"));

const due = { ...issueDetailOf("x"), target_date: "2026-10-13" };
const both = { ...due, start_date: "2026-10-01" };
const dates = { start_date: true, due_date: true };
let tab: Awaited<ReturnType<typeof issueSelectionTab>>;
beforeEach(async () => {
  tab = await issueSelectionTab();
  bound.app = tab.app;
  vi.setSystemTime(new Date(2026, 9, 12, 23, 59));
  tab.app.issue.issues.acceptRead(due, tab.app.issue.captureRead());
});
afterEach(async () => tab.close());

function Detail() {
  const issueOperations = useIssueOperations("ws", "A", "x");
  return (
    <IssueDetailsSidebar workspaceSlug="ws" projectId="A" issueId="x" issueOperations={issueOperations} isEditable />
  );
}
function Preview() {
  const issueOperations = useIssueOperations("ws", "A", "x");
  return (
    <PeekOverviewProperties
      workspaceSlug="ws"
      projectId="A"
      issueId="x"
      issueOperations={issueOperations}
      disabled={false}
    />
  );
}
const child = (issue: typeof due) => (
  <SubIssuesListItemProperties
    workspaceSlug="ws"
    parentIssueId="parent"
    issueId="x"
    issue={issue}
    displayProperties={dates}
    canEdit
    updateSubIssue={async () => {}}
  />
);
const card = (issue: typeof due) => (
  <WorkItemPreviewCard projectId="A" stateDetails={{ id: "state" }} workItem={issue} />
);
const draft = draftOf("d", "id-ws");
/** What the detail and its preview hang their dialogs on; none is opened here. */
const modals = new IssueDetailModals(() => {});

/** The place drawn, and then the states of the work item's project given, as they may be on a page just opened. */
async function show(place: ReactNode) {
  await tab.render(
    <SWRConfig value={{ provider: () => new Map() }}>
      <MemoryRouter>
        <IssueDetailModalContext.Provider value={modals}>{place}</IssueDetailModalContext.Provider>
      </MemoryRouter>
    </SWRConfig>
  );
  await act(async () => void (await tab.app.state.fetchProjectStates("A")));
}

/** The due dates in red. */
const inRed = () => [...document.querySelectorAll(".text-danger-primary")].map((date) => date.textContent);

it.each<[string, () => ReactNode]>([
  ["its detail", () => <Detail />],
  ["its preview", () => <Preview />],
  ["its parent's list", () => child(due)],
  ["its parent's list, its two dates in one", () => child(both)],
  ["its card", () => card(due)],
  ["its card, its two dates in one", () => card(both)],
  [
    "a list, its two dates in one",
    () => (
      <IssueProperties
        issue={both}
        updateIssue={undefined}
        displayProperties={dates}
        isReadOnly={false}
        className=""
        activeLayout="list"
      />
    ),
  ],
  [
    "a draft's row",
    () => (
      <DraftIssueProperties
        issue={{
          ...draft,
          project_id: "A",
          payload: { ...draft.payload, state_id: "state", target_date: "2026-10-13" },
        }}
        name="Draft"
        workspaceSlug="ws"
        updateIssue={async () => {}}
        className=""
      />
    ),
  ],
])("turns red as its day comes in %s", async (_, place) => {
  await show(place());
  expect(inRed()).toEqual([]);
  await act(async () => vi.advanceTimersByTimeAsync(120_000));
  expect(inRed()).toEqual([expect.stringContaining("13, 2026")]);
});
