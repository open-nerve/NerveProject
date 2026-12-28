// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { useForm } from "react-hook-form";
import { expect, it, vi } from "vitest";
import { draw, host } from "@/lib/fake-dom";
import { issueOf } from "@/store/issue/fake-issues";
import type { IssueFormValues } from "../types";
import { IssueDefaultProperties } from "./default-properties";

vi.mock("@/hooks/store/user", () => ({ useUserPermissions: () => ({ can: () => false }) }));
vi.mock("./date-fields", () => ({ IssueDateFields: () => null }));
vi.mock("./planning-fields", () => ({ IssuePlanningFields: () => null }));
vi.mock("@/components/dropdowns/member/dropdown", () => ({ MemberDropdown: () => null }));
vi.mock("@/components/dropdowns/priority", () => ({ PriorityDropdown: () => null }));
vi.mock("@/components/dropdowns/state/dropdown", () => ({ StateDropdown: () => null }));
vi.mock("@/components/issues/select", () => ({ IssueLabelSelect: () => null }));
vi.mock("@/components/issues/parent-issues-list-modal", () => ({ ParentIssuesListModal: () => null }));
vi.mock("@/components/issues/issue-detail/issue-identifier", () => ({
  IssueIdentifier: ({ issueId }: { issueId: string }) => <b>{issueId}</b>,
}));

function Properties({ held }: { held: boolean }) {
  const { control } = useForm<IssueFormValues>();
  return (
    <IssueDefaultProperties
      control={control}
      id="child"
      projectId="A"
      workspaceSlug="ws"
      parentId="parent"
      parent={held ? issueOf("parent") : undefined}
      isDraft={false}
      planningLoading={false}
    />
  );
}
it.each([
  { held: true, name: "parent" },
  { held: false, name: "common.parent" },
])("the parent's button has a name whether or not the form has the parent: $held", async ({ held, name }) => {
  await draw(<Properties held={held} />);
  expect([...host.querySelectorAll("button")].map((button) => button.textContent)).toEqual([name]);
});
