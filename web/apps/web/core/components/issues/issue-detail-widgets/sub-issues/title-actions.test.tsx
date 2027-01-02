// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { expect, it, vi } from "vitest";
import { draw, host } from "@/lib/fake-dom";
import { SubWorkItemTitleActions } from "./title-actions";

const members = vi.fn((project: string) => [project + "-member"]);
vi.mock("@/hooks/store/use-member", () => ({ useMember: () => ({ project: { getProjectMemberIds: members } }) }));
vi.mock("@/hooks/store/use-project-state", () => ({ useProjectState: () => ({ getProjectStates: () => [] }) }));
vi.mock("@/hooks/store/use-issue-detail", () => ({
  useIssueDetail: () => ({ subIssues: { filters: { getSubIssueFilters: () => undefined } } }),
}));
vi.mock("./display-filters", () => ({ SubIssueDisplayFilters: () => null }));
vi.mock("./filters", () => ({ SubIssueFilters: ({ memberIds }: { memberIds: string[] }) => memberIds.join(",") }));
vi.mock("./quick-action-button", () => ({ SubIssuesActionButton: () => null }));

it("changes the member filter with the parent issue's project", async () => {
  await draw(<SubWorkItemTitleActions disabled parentId="one" projectId="web" />);
  expect(host.textContent).toBe("web-member");
  await draw(<SubWorkItemTitleActions disabled parentId="two" projectId="api" />);
  expect(host.textContent).toBe("api-member");
  expect(members).toHaveBeenLastCalledWith("api", false);
});
