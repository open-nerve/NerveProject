/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { EIssuesStoreType, type TListPageType } from "@nerve/types";
import { sessionKey } from "@/lib/session-key";
import { issueOf, issuePageOf, issueStoreTab } from "@/store/issue/fake-issues";
import { json, problem } from "@/lib/auth/fake-nerve";
import { track, until } from "@/lib/auth/fake-time";
import type { IssueListBinding } from "@/store/issue/helpers/issue-list-binding";
import { useIssueListMount } from "./use-issue-list-mount";
import type { IssueActions } from "./use-issues-actions";

type Select = IssueActions["selectIssues"];
const f = vi.hoisted(() => ({
  params: {} as Record<string, string>,
  role: undefined as number | undefined,
  login: "x",
  calls: [] as unknown[][],
}));
vi.mock("react-router", () => ({ useParams: () => f.params }));
vi.mock("@/hooks/store/user", () => ({
  useUserPermissions: () => ({
    getProjectRoleByWorkspaceSlugAndProjectId: () => f.role,
    getWorkspaceRoleByWorkspaceSlug: () => f.role,
  }),
}));
// How the list is shown and read is use-list-read.test.tsx's: here, by what key, and which list it is.
vi.mock("./use-list-read", () => ({
  useListRead: (_root: unknown, key: unknown, select: unknown) => {
    f.calls.push([key, select]);
  },
}));
vi.mock("@/lib/auth/api-client", () => ({ tokenManager: {}, publicClient: {} }));
vi.mock("@/hooks/store/store-context", () => ({ rootStore: {} }));
beforeEach(() => {
  vi.useFakeTimers();
  f.params = { workspaceSlug: "ws", projectId: "A", userId: "actor" };
  f.role = undefined;
  f.calls = [];
});

afterEach(() => vi.useRealTimers());

it("gates actual list fetches for unknown, nonmember, and guest scopes", async () => {
  const tab = await issueStoreTab();
  const project: Select = (options) => tab.app.issue.projectIssues.selectIssues("ws", "A", options);
  const archived: Select = (options) => tab.app.issue.archivedIssues.selectIssues("ws", "A", options);
  const profile: Select = (options) =>
    tab.app.issue.profileIssues.selectIssues("ws", { userID: "actor", view: "assigned" }, options);
  const selects = [project, archived, profile];
  const types: TListPageType[] = [EIssuesStoreType.PROJECT, EIssuesStoreType.ARCHIVED, EIssuesStoreType.PROFILE];
  for (const role of [undefined, 5, 15, 20]) {
    f.role = role;
    f.calls = [];
    types.forEach((type, i) => useIssueListMount(type, tab.app.issue, selects[i]!, { limit: 20 }, "assigned"));
    expect(f.calls.map(([key]) => !!key)).toEqual(
      role === undefined ? [false, false, false] : role === 5 ? [true, false, false] : [true, true, true]
    );
  }
  f.params.projectId = undefined as never;
  f.role = 15;
  f.calls = [];
  useIssueListMount(EIssuesStoreType.PROJECT, tab.app.issue, project, { limit: 20 });
  const [key] = f.calls[0]!;
  expect(sessionKey({ status: "signed-in", loginId: "x" }, ...(key as [string, ...string[]]))).toBeNull();
  expect(tab.nerve.calls).toEqual([]);
  tab.app.dispose();
});

it("keys a real list by login and drops a retired session's late answer; refusal reaches the caller", async () => {
  const x = await issueStoreTab();
  const y = await issueStoreTab();
  f.role = 15;
  const run = (tab: typeof x) => {
    f.calls = [];
    useIssueListMount(
      EIssuesStoreType.PROJECT,
      tab.app.issue,
      (options) => tab.app.issue.projectIssues.selectIssues("ws", "A", options),
      { limit: 20 }
    );
    return f.calls[0]!;
  };
  const [kx, selectX] = run(x) as [unknown, () => IssueListBinding];
  const [ky, selectY] = run(y) as [unknown, () => IssueListBinding];
  expect(sessionKey({ status: "signed-in", loginId: "x" }, ...(kx as [string, ...string[]]))).not.toEqual(
    sessionKey({ status: "signed-in", loginId: "y" }, ...(ky as [string, ...string[]]))
  );
  const old = track(selectX().fetchFirst());
  await until(() => x.nerve.calls.length === 1, "old list");
  x.app.dispose();
  x.nerve.calls[0]!.answer(json(200, issuePageOf([issueOf("old")])));
  await until(() => old.settled, "old answer");
  expect(old.value).toBeUndefined();
  expect(x.app.issue.issues.held("old")).toBeUndefined();
  expect(y.app.issue.issues.held("old")).toBeUndefined();
  const fresh = track(selectY().fetchFirst());
  await until(() => y.nerve.calls.length === 1, "new list");
  y.nerve.calls[0]!.answer(problem(403, "forbidden"));
  await until(() => fresh.settled, "refusal");
  expect(fresh.error).toBeDefined();
  expect(y.app.issue.projectIssues.currentList?.error).toBeDefined();
  y.app.dispose();
});

// P5b spec 2.1: a cycle page's list is its project's, gated as the project's, and each cycle has its own key.
it("keys a cycle page's list by its cycle and gates it as its project's list", async () => {
  const tab = await issueStoreTab();
  const keyOf = (params: Record<string, string>, role: number | undefined) => {
    f.params = params;
    f.role = role;
    f.calls = [];
    useIssueListMount(EIssuesStoreType.CYCLE, tab.app.issue, () => undefined, { limit: 20 });
    const [key] = f.calls[0]!;
    return key ? sessionKey({ status: "signed-in", loginId: "x" }, ...(key as [string, ...string[]])) : null;
  };
  const one = keyOf({ workspaceSlug: "ws", projectId: "A", cycleId: "C1" }, 5);
  const two = keyOf({ workspaceSlug: "ws", projectId: "A", cycleId: "C2" }, 5);
  expect(one).toContain("C1");
  expect(two).toContain("C2");
  expect(one).not.toEqual(two);
  expect(keyOf({ workspaceSlug: "ws", projectId: "A" }, 15)).toBeNull();
  expect(keyOf({ workspaceSlug: "ws", projectId: "A", cycleId: "C1" }, undefined)).toBeNull();
  tab.app.dispose();
});

// P6b spec 2.3: a module page's list is its project's with the module, gated as the project's: each module has its own
// key, apart from a cycle's of the same id, and none until the route names a module.
it("keys a module page's list by its module and gates it as its project's list", async () => {
  const tab = await issueStoreTab();
  const keyOf = (type: TListPageType, params: Record<string, string>, role: number | undefined) => {
    f.params = params;
    f.role = role;
    f.calls = [];
    useIssueListMount(type, tab.app.issue, () => undefined, { limit: 20 });
    const [key] = f.calls[0]!;
    return key ? sessionKey({ status: "signed-in", loginId: "x" }, ...(key as [string, ...string[]])) : null;
  };
  const one = keyOf(EIssuesStoreType.MODULE, { workspaceSlug: "ws", projectId: "A", moduleId: "M1" }, 5);
  const two = keyOf(EIssuesStoreType.MODULE, { workspaceSlug: "ws", projectId: "A", moduleId: "M2" }, 5);
  expect(one).toContain("M1");
  expect(two).toContain("M2");
  expect(one).not.toEqual(two);
  expect(one).not.toEqual(keyOf(EIssuesStoreType.CYCLE, { workspaceSlug: "ws", projectId: "A", cycleId: "M1" }, 5));
  expect(keyOf(EIssuesStoreType.MODULE, { workspaceSlug: "ws", projectId: "A" }, 15)).toBeNull();
  expect(keyOf(EIssuesStoreType.MODULE, { workspaceSlug: "ws", projectId: "A", moduleId: "M1" }, undefined)).toBeNull();
  tab.app.dispose();
});
