// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { act } from "react";
import { createRoot } from "react-dom/client";
import { useForm } from "react-hook-form";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { issueOf } from "@/store/issue/fake-issues";
import type { IssueFormValues } from "../types";
import { IssueDefaultProperties } from "./default-properties";

vi.mock("@nerve/i18n", () => import("@/lib/fake-i18n"));
vi.mock("@/hooks/store/user", () => ({ useUserPermissions: () => ({ allowPermissions: () => false }) }));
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

let host: HTMLDivElement, root: ReturnType<typeof createRoot>;
beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
});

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
  await act(async () => root.render(<Properties held={held} />));
  expect([...host.querySelectorAll("button")].map((button) => button.textContent)).toEqual([name]);
});
