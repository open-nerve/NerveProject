// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import type { ReactNode } from "react";
import { expect, it, vi } from "vitest";
import { saidIn } from "@/lib/fake-languages";
import { projectOf, stateOf } from "@/store/project/fake-projects";
import { FilterAssignees } from "./assignee";
import { FilterDueDate } from "./due-date";
import { FilterProjects } from "./project";
import { FilterStartDate } from "./start-date";
import { FilterState } from "./state";
import { FilterStateGroup } from "./state-group";

// The words of the sub-work items' filters, in the texts of both languages: each section's title, the caller among the
// members, the button that shows the rest, a day of one's own, and a search that finds nothing.

vi.mock("@/lib/auth/api-client", () => ({ tokenManager: undefined, publicClient: undefined }));
vi.mock("@/hooks/store/store-context", () => ({ StoreContext: undefined, rootStore: undefined }));
vi.mock("@/hooks/use-profile-image", () => import("@/lib/fake-profile-image"));
vi.mock("@/hooks/use-route-workspace", () => ({ useRouteWorkspace: () => undefined }));
vi.mock("@/hooks/store/user", () => ({ useUser: () => ({ data: { id: "u-1" } }) }));
vi.mock("@/hooks/store/use-member", () => ({
  useMember: () => ({ getUserDetails: (id: string) => ({ id, display_name: `m${id}` }) }),
}));
const web = projectOf("WEB", "w-acme");
const six = [1, 2, 3, 4, 5, 6];
vi.mock("@/hooks/store/use-project", () => ({
  useProject: () => ({
    joinedProjectIds: six.map(String),
    getProjectById: (id: string) => ({ ...web, id, name: `p${id}` }),
  }),
}));
vi.mock("@/hooks/store/use-project-state", () => ({
  useProjectState: () => ({ getStatePercentageInGroup: () => undefined }),
}));

const states = six.map((n) => ({ ...stateOf(web, `s${n}`, "started", n), id: `s${n}` }));
const read = (host: HTMLElement) => host.textContent!;
const section = { appliedFilters: ["x"], handleUpdate: () => {} };
const sections: Record<string, (searchQuery: string) => ReactNode> = {
  assignee: (searchQuery) => (
    <FilterAssignees {...section} searchQuery={searchQuery} memberIds={six.map((n) => `u-${n}`)} />
  ),
  project: (searchQuery) => <FilterProjects {...section} searchQuery={searchQuery} />,
  state: (searchQuery) => <FilterState {...section} searchQuery={searchQuery} states={states} />,
  stateGroup: (searchQuery) => <FilterStateGroup {...section} searchQuery={searchQuery} />,
  startDate: (searchQuery) => <FilterStartDate {...section} searchQuery={searchQuery} />,
  dueDate: (searchQuery) => <FilterDueDate {...section} searchQuery={searchQuery} />,
};

it.each([
  ["assignee", "en", "Assignee (1)", ["You", "View all"]],
  ["assignee", "zh-CN", "负责人 (1)", ["您", "查看全部"]],
  ["project", "en", "Project (1)", ["View all"]],
  ["project", "zh-CN", "项目 (1)", ["查看全部"]],
  ["state", "en", "State (1)", ["View all"]],
  ["state", "zh-CN", "状态 (1)", ["查看全部"]],
  ["stateGroup", "en", "State group (1)", ["Backlog", "Canceled"]],
  ["stateGroup", "zh-CN", "状态组 (1)", ["待规划", "已取消"]],
  ["startDate", "en", "Start date (1)", ["1 week from now", "2 months from now", "Custom"]],
  ["startDate", "zh-CN", "开始日期 (1)", ["1 周后", "2 个月后", "自定义"]],
  ["dueDate", "en", "Due date (1)", ["1 week from now", "2 months from now", "Custom"]],
  ["dueDate", "zh-CN", "截止日期 (1)", ["1 周后", "2 个月后", "自定义"]],
] as const)("the %s section, in %s", async (of, language, title, words) => {
  const listed = await saidIn(language, sections[of]!(""), read);
  expect([listed.startsWith(title), words.filter((word) => !listed.includes(word))]).toEqual([true, []]);
  const none = await saidIn(language, sections[of]!("zzz"), read);
  expect(none).toBe(`${title}${language === "en" ? "No matches found" : "未找到匹配项"}`);
});

it.each([
  ["a group of states", "stateGroup", "已完成", "状态组 (1)已完成"],
  ["a time from now", "dueDate", "2 周", "截止日期 (1)2 周后自定义"],
] as const)("finds %s by its name in the page's language", async (_what, of, search, says) => {
  expect(await saidIn("zh-CN", sections[of]!(search), read)).toBe(says);
});
