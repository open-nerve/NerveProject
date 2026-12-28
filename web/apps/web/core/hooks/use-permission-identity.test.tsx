// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { act } from "react";
import { observer } from "mobx-react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { issueStoreTab } from "@/store/issue/fake-issues";
import { loadProjects, projectOf } from "@/store/project/fake-projects";
import { loadWorkspaces } from "@/store/workspace/fake-workspaces";
import { usePermissionIdentity } from "./use-permission-identity";

// Which changes of the caller's permission give another name: his role in the project it names, in any project without
// one, and in the workspace itself for a member's alone. The stores and what nerve answers them are real.

const state = vi.hoisted(() => ({ tab: undefined as Awaited<ReturnType<typeof issueStoreTab>> | undefined }));
vi.mock("@/lib/auth/api-client", () => ({ tokenManager: {}, publicClient: {} }));
vi.mock("@/hooks/store/use-issue-detail", () => ({ useIssueDetail: () => state.tab!.app.issue.issueDetail }));
let root: Root;
let names: string[];
const Page = observer(function Page() {
  names = [
    usePermissionIdentity("ws", "A"),
    usePermissionIdentity("ws", undefined),
    usePermissionIdentity("ws", "A", { member: true }),
  ];
  return null;
});
beforeEach(async () => {
  vi.useFakeTimers();
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  state.tab = await issueStoreTab();
  root = createRoot(document.createElement("div"));
});
afterEach(async () => {
  await act(async () => root.unmount());
  state.tab!.app.dispose();
  vi.useRealTimers();
});

it("names the permission anew as what it covers changes, and not as anything else does", async () => {
  const { app, nerve, workspace, project } = state.tab!;
  // an admin of the project is one whatever his role in the workspace
  const own = { ...project, member_role: 20 as const };
  const peer = projectOf("peer", workspace.id);
  const list = (projects: (typeof own | typeof peer)[]) =>
    act(async () => loadProjects(nerve, app.projectRoot.project, workspace, projects));
  /** Which of the names are others once change was made: the project's, any project's, a member's of the project. */
  const renamed = async (change: () => Promise<unknown>) => {
    const before = names;
    await change();
    return names.map((name, at) => name !== before[at]);
  };
  await list([own, peer]);
  await act(async () => root.render(<Page />));

  expect(await renamed(() => list([{ ...own, name: "Renamed" }, peer]))).toEqual([false, false, false]);
  expect(await renamed(() => list([own]))).toEqual([false, true, false]);
  const lost = async () => {
    await list([]);
    await list([own]);
  };
  expect(await renamed(lost)).toEqual([true, true, true]);
  const promoted = () => act(async () => loadWorkspaces(nerve, app.workspaceRoot, [{ ...workspace, role: 20 }]));
  expect(await renamed(promoted)).toEqual([false, false, true]);
});
