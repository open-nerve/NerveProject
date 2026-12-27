// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import type { ReactNode } from "react";
import { MemoryRouter, Route, Routes } from "react-router";
import { expect, it, vi } from "vitest";
import { saidIn } from "@/lib/fake-languages";
import { issueOf } from "@/store/issue/fake-issues";
import { labelOf, projectOf } from "@/store/project/fake-projects";
import { SubIssuesCollapsibleTitle } from "../issue-detail-widgets/sub-issues/title";
import { ProjectArchivedEmptyState } from "./empty-states/archived-issues";
import { FilterSubGroupBy } from "./filters/header/display-filters/sub-group-by";
import { IssuePropertyLabels } from "./properties/labels";
import { SpreadsheetAssigneeColumn } from "./spreadsheet/columns/assignee-column";
import { SpreadsheetDueDateColumn } from "./spreadsheet/columns/due-date-column";
import { SpreadsheetLabelColumn } from "./spreadsheet/columns/label-column";
import { SpreadsheetStartDateColumn } from "./spreadsheet/columns/start-date-column";
import { SpreadsheetSubIssueColumn } from "./spreadsheet/columns/sub-issue-column";

// What the lists of work items say beside their rows' own words, in the texts of both languages. A tooltip shows its
// label beside what it is the tooltip of (fake-controls.ts); the stores and the dropdowns that need them are stand-ins.

const web = projectOf("WEB", "w-acme");
const labels = ["Bug", "Docs", "Ops"].map((name, n) => labelOf(web, name, n));
vi.mock("@/lib/auth/api-client", () => ({ tokenManager: undefined, publicClient: undefined }));
vi.mock("@/hooks/store/store-context", () => ({ StoreContext: undefined, rootStore: undefined }));
vi.mock("@makeplane/propel/components/tooltip", () => import("@/lib/fake-controls"));
vi.mock("@/hooks/store/use-project", () => ({ useProject: () => ({ getProjectIdentifierById: () => undefined }) }));
vi.mock("@/hooks/store/use-project-state", () => ({ useProjectState: () => ({ getStateById: () => undefined }) }));
vi.mock("@/hooks/store/user", () => ({
  useUserPermissions: () => ({ allowPermissions: () => true }),
  useUserProfile: () => ({ data: undefined }),
}));
vi.mock("@/hooks/store/use-issue-detail", () => ({
  useIssueDetail: () => ({
    rootIssueStore: { sends: { of: () => new Set() } },
    subIssues: { subIssuesByIssueId: () => ["a", "b"], stateDistributionByIssueId: () => ({ completed: ["a"] }) },
  }),
}));
vi.mock("@/hooks/store/work-item-filters/use-work-item-filter-instance", () => ({
  useWorkItemFilterInstance: () => ({ hasActiveFilters: true, clearFilters: () => {} }),
}));
vi.mock("@/hooks/use-route-list-words", () => ({ useRouteListWords: () => () => true }));
vi.mock("../use-issue-labels", () => ({ useIssueLabels: () => labels }));
vi.mock("./properties/label-dropdown", () => ({ LabelDropdown: ({ label }: { label: ReactNode }) => label }));
vi.mock("@/components/dropdowns/member/dropdown", () => ({
  MemberDropdown: ({ placeholder }: { placeholder: string }) => placeholder,
}));

const issue = { ...issueOf("x"), sub_issues_count: 2, start_date: null, target_date: null };
const cell = { issue, onChange: () => {}, onClose: () => {}, disabled: false };
const nothing = () => {};
/** The words of an element's names for a screen reader, after its text. */
const text = (host: HTMLElement) =>
  [host.textContent, ...[...host.querySelectorAll("[aria-label]")].map((el) => el.getAttribute("aria-label"))].join(
    " "
  );

it.each<{ of: string; node: ReactNode; en: string; zh: string }>([
  {
    of: "many labels",
    node: <IssuePropertyLabels projectId={web.id} value={labels.map((label) => label.id)} onChange={nothing} />,
    en: "3 Labels",
    zh: "3 个标签",
  },
  {
    of: "no label",
    node: <IssuePropertyLabels projectId={web.id} value={[]} onChange={nothing} />,
    en: "Labels: None",
    zh: "标签: 无",
  },
  {
    of: "sub-work items",
    node: <SpreadsheetSubIssueColumn issue={issue} />,
    en: "2 sub-work items",
    zh: "2 个子工作项",
  },
  { of: "assignees", node: <SpreadsheetAssigneeColumn {...cell} />, en: "Assignees", zh: "负责人" },
  { of: "labels", node: <SpreadsheetLabelColumn {...cell} />, en: "Select labels", zh: "选择标签" },
  { of: "a start date", node: <SpreadsheetStartDateColumn {...cell} />, en: "Start date", zh: "开始日期" },
  { of: "a due date", node: <SpreadsheetDueDateColumn {...cell} />, en: "Due date", zh: "截止日期" },
  {
    of: "the sub-groupings",
    node: <FilterSubGroupBy displayFilters={{}} handleUpdate={nothing} subGroupByOptions={["priority"]} />,
    en: "Sub-group by",
    zh: "子分组方式",
  },
  { of: "an archive filtered to none", node: <ProjectArchivedEmptyState />, en: "Clear filters", zh: "清除筛选条件" },
  {
    of: "the sub-work items' progress",
    node: <SubIssuesCollapsibleTitle parentIssueId="x" />,
    en: "Sub-work-item progress",
    zh: "子工作项进度",
  },
])("$of, in both languages", async ({ node, en, zh }) => {
  const routed = (
    <MemoryRouter initialEntries={["/acme/A"]}>
      <Routes>
        <Route path="/:workspaceSlug/:projectId" element={node} />
      </Routes>
    </MemoryRouter>
  );
  expect([await saidIn("en", routed, text), await saidIn("zh-CN", routed, text)]).toEqual([
    expect.stringContaining(en),
    expect.stringContaining(zh),
  ]);
});
