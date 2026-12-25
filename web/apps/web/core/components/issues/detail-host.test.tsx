// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { act, StrictMode, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { SWRConfig } from "swr";
import { observer } from "mobx-react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { issueDetailOf, issueLinkOf, issueStoreTab } from "@/store/issue/fake-issues";
import { settle } from "@/lib/auth/fake-time";
import { json, problem, type Call } from "@/lib/auth/fake-nerve";
import { loadProjects } from "@/store/project/fake-projects";
import * as detailHooks from "@/hooks/store/use-issue-detail";
import { IssueDetailRoot } from "./issue-detail/root";
import { IssuePeekOverview } from "./peek-overview/root";

vi.mock("@/lib/auth/api-client", () => ({ tokenManager: { state: { loginId: "host" } }, publicClient: {} }));
vi.mock("@/lib/auth/use-session", () => ({ useSession: () => ({ status: "signed-in", loginId: "host" }) }));
vi.mock("@/lib/store-context", () => ({ rootStore: {} }));
vi.mock("@nerve/i18n", () => import("@/lib/fake-i18n"));
vi.mock("react-router", () => ({ useNavigate: () => vi.fn() }));
vi.mock("@/hooks/store/use-issue-detail", async (original) => {
  const actual = await original<typeof import("@/hooks/store/use-issue-detail")>();
  return {
    ...actual,
    useIssueDetail: () => tab.app.issue.issueDetail,
    useIssueDetailModals: actual.useIssueDetailModals,
  };
});
vi.mock("@/hooks/store/user", () => ({ useUserPermissions: () => tab.app.user.permission }));
vi.mock("@/hooks/store/use-app-theme", () => ({
  useAppTheme: () => ({ issueDetailSidebarCollapsed: false, toggleIssueDetailSidebar: () => {} }),
}));
vi.mock("@/hooks/store/use-issues", () => ({ useIssues: () => ({ issues: tab.app.issue.projectIssues }) }));
vi.mock("@/hooks/use-issue-layout-store", () => ({ useIssueStoreType: () => undefined }));
// Probe the ownership boundary through the actual route/peek roots. Leaf rendering is independent.
vi.mock("./issue-detail/main-content", () => ({
  IssueMainContent: (props: { issueId: string }) => <Probe id={props.issueId} />,
}));
vi.mock("./issue-detail/sidebar", () => ({ IssueDetailsSidebar: () => null }));
vi.mock("./peek-overview/view", () => ({
  IssueView: (props: { issueId: string }) => <Probe id={`peek-${props.issueId}`} />,
}));

let tab: Awaited<ReturnType<typeof issueStoreTab>>;
let element: HTMLDivElement;
let root: ReturnType<typeof createRoot>;
type Modals = ReturnType<typeof detailHooks.useIssueDetailModals>;
const held = new Map<string, Modals>();
const rendered: string[] = [];
const Probe = observer(function Probe({ id }: { id: string }) {
  rendered.push(id);
  const modals = detailHooks.useIssueDetailModals();
  held.set(id, modals);
  return (
    <button onClick={() => modals.toggleIssueLinkModal(true)}>
      {id}:{String(modals.isIssueLinkModalOpen)}
    </button>
  );
});
beforeEach(async () => {
  vi.useFakeTimers();
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  tab = await issueStoreTab();
  tab.nerve.respond = (call) => {
    if (/^\/api\/v0\/issues\/[^/]+$/.test(call.path))
      call.answer(json(200, issueDetailOf(call.path.split("/").at(-1)!)));
    else call.answer(json(200, { data: [], next_cursor: null }));
  };
  expect(
    (
      await settle(
        Promise.all(["old", "new"].map((id) => tab.app.issue.issueDetail.issue.fetchIssueCore("ws", "A", id))),
        "core fixtures"
      )
    ).error
  ).toBeUndefined();
  held.clear();
  rendered.length = 0;
  element = document.createElement("div");
  document.body.append(element);
  root = createRoot(element);
});
afterEach(async () => {
  await act(async () => root.unmount());
  element.remove();
  tab.app.dispose();
  vi.useRealTimers();
});
const render = async (view: ReactNode) =>
  act(async () =>
    root.render(
      <StrictMode>
        <SWRConfig value={{ provider: () => new Map() }}>{view}</SWRConfig>
      </StrictMode>
    )
  );
const detail = (id: string, key = "detail") => (
  <IssueDetailRoot key={key} workspaceSlug="ws" projectId="A" issueId={id} />
);
const openAll = (state: Modals) => {
  state.toggleIssueLinkModal(true);
  state.setIssueLinkData(issueLinkOf("link"));
  state.toggleCreateIssueModal(true);
  state.toggleParentIssueModal("old");
  state.toggleDeleteIssueModal("old");
  state.toggleSubIssuesModal("old");
  state.setRelationKey("relates_to");
  state.toggleRelationModal("old", "relates_to");
  state.setIssueCrudOperationState({
    create: { toggle: true, parentIssueId: "old" },
    existing: { toggle: true, parentIssueId: "old" },
  });
};
it("closesOwnedModalsOnScopeChange", async () => {
  await render(detail("old"));
  const old = held.get("old")!;
  await act(async () => openAll(old));
  await render(detail("new"));
  expect(old.isAnyModalOpen).toBe(false);
  expect(old.issueLinkData).toBeNull();
  expect(old.relationKey).toBeNull();
  expect(old.isRelationModalOpen).toBeNull();
  expect(old.issueCrudOperationState).toEqual({
    create: { toggle: false, parentIssueId: undefined },
    existing: { toggle: false, parentIssueId: undefined },
  });
  expect(held.get("new")!.isAnyModalOpen).toBe(false);
});
it("keepsTheNewOwnersModalWhenTheOldHostUnmounts", async () => {
  await render(
    <>
      {detail("old", "old")}
      {detail("new", "new")}
    </>
  );
  const old = held.get("old")!;
  const next = held.get("new")!;
  await act(async () => openAll(old));
  expect(next.isAnyModalOpen).toBe(false);
  await act(async () => next.toggleIssueLinkModal(true));
  await render(<>{detail("new", "new")}</>);
  expect(old.isAnyModalOpen).toBe(false);
  expect(next.isIssueLinkModalOpen).toBe(true);
});
it("doesNotFinishAnOldHostsActionInTheNewScope", async () => {
  await render(detail("old"));
  const old = held.get("old")!;
  let finish!: () => void;
  const pending = new Promise<void>((resolve) => {
    finish = resolve;
  });
  const action = pending.then(() => old.toggleIssueLinkModal(false));
  await render(detail("new"));
  const next = held.get("new")!;
  await act(async () => next.toggleIssueLinkModal(true));
  await act(async () => {
    finish();
    await action;
  });
  expect(next.isIssueLinkModalOpen).toBe(true);
});
it("what a dialog of an old host has added opens no section of the new one", async () => {
  await render(detail("old"));
  const old = held.get("old")!;
  await render(detail("new"));
  const open = () => tab.app.issue.issueDetail.openWidgets.includes("relations");
  await act(async () => old.openWidget("relations"));
  expect(open()).toBe(false);
  await act(async () => held.get("new")!.openWidget("relations"));
  expect(open()).toBe(true);
});
/** The canonical read, again but for an item not held, that the function returned gives nerve's answer to. */
const readAgain = async (id: string) => {
  const rereads: Call[] = [];
  const respond = tab.nerve.respond!;
  tab.nerve.respond = (call) => (call.path === `/api/v0/issues/${id}` ? void rereads.push(call) : respond(call));
  let reread!: Promise<unknown>;
  await act(async () => {
    reread = tab.app.issue.issues.refreshAuthoritative(id, { afterWrite: true }).catch(() => undefined);
    await vi.advanceTimersByTimeAsync(0);
  });
  expect(rereads).toHaveLength(1);
  return (answer: Response) =>
    act(async () => {
      tab.nerve.respond = respond;
      rereads[0]!.answer(answer);
      await reread;
    });
};
it("a body whose work item is read again stays, with the dialogs open in it", async () => {
  await render(detail("old"));
  const modals = held.get("old")!;
  await act(async () => openAll(modals));
  const body = element.querySelector("button");
  const answer = await readAgain("old");
  expect([element.querySelector("button"), body?.textContent]).toEqual([body, "old:true"]);
  await answer(json(200, issueDetailOf("old")));
  expect([element.querySelector("button"), body?.textContent]).toEqual([body, "old:true"]);
  expect([held.get("old"), modals.isAnyModalOpen]).toEqual([modals, true]);
});
it("the page of a work item not held yet says that it loads while that is read, not that there is none", async () => {
  const answer = await readAgain("first");
  await render(detail("first"));
  expect(element.querySelector('[role="status"]')?.textContent).toBe("common.loading");
  expect(element.textContent).not.toContain("issue.empty_state.issue_detail");
  await answer(json(200, issueDetailOf("first")));
  expect(element.querySelector("button")?.textContent).toBe("first:false");
  const gone = await readAgain("first");
  await gone(problem(404, "issue.not_found"));
  expect(element.textContent).toContain("issue.empty_state.issue_detail");
});
/** A read again that fails withdraws the item: the body, with every dialog drawn in it, unmounts. */
const withdrawn = async (id: string) => {
  await (
    await readAgain(id)
  )(problem(503, "server_busy"));
  expect(tab.app.issue.issues.getIssueById(id)).toBeUndefined();
  return async () => (await readAgain(id))(json(200, issueDetailOf(id)));
};
it("a body withdrawn as its work item could not be read again takes its open dialogs with it", async () => {
  await render(detail("old"));
  await act(async () => openAll(held.get("old")!));
  expect(element.querySelector("button")?.textContent).toBe("old:true");
  const reshow = await withdrawn("old");
  expect([...element.querySelectorAll("button")].map((button) => button.textContent)).not.toContain("old:true");
  await reshow();
  // The body shown after that opens none of the dialogs whose own form state went with the old body.
  expect(element.querySelector("button")?.textContent).toBe("old:false");
  expect(held.get("old")!.isAnyModalOpen).toBe(false);
  expect(held.get("old")!.issueLinkData).toBeNull();
});
it("a peek whose item could not be read again shows its body again with no dialog open", async () => {
  tab.app.issue.issueDetail.setPeekIssue({ workspaceSlug: "ws", projectId: "A", issueId: "old" });
  await render(<IssuePeekOverview hostScope="one" />);
  await act(async () => openAll(held.get("peek-old")!));
  await (
    await withdrawn("old")
  )();
  expect(held.get("peek-old")!.isAnyModalOpen).toBe(false);
  expect(element.querySelector("button")?.textContent).toBe("peek-old:false");
});
it("permission ABA and StrictMode release local payloads without reviving a retired host", async () => {
  await render(<StrictMode>{detail("old")}</StrictMode>);
  const old = held.get("old")!;
  await act(async () => openAll(old));
  await act(async () => {
    await loadProjects(tab.nerve, tab.app.projectRoot.project, tab.workspace, [{ ...tab.project, member_role: 5 }]);
    await loadProjects(tab.nerve, tab.app.projectRoot.project, tab.workspace, [tab.project]);
  });
  expect(old.isAnyModalOpen).toBe(false);
  await act(async () => old.toggleIssueLinkModal(true));
  expect(held.get("old")!.isAnyModalOpen).toBe(false);
});
it("peek teardown clears its selected issue but does not erase a replacement peek", async () => {
  tab.app.issue.issueDetail.setPeekIssue({ workspaceSlug: "ws", projectId: "A", issueId: "old" });
  await render(<IssuePeekOverview hostScope="test-route" />);
  const old = held.get("peek-old")!;
  await act(async () => {
    openAll(old);
    tab.app.issue.issueDetail.setPeekIssue({ workspaceSlug: "ws", projectId: "A", issueId: "new" });
  });
  expect(tab.app.issue.issueDetail.peekIssue?.issueId).toBe("new");
  expect(old.isAnyModalOpen).toBe(false);
  await render(null);
  expect(tab.app.issue.issueDetail.peekIssue).toBeUndefined();
});

it("changing the route that hosts a peek ends the previous selection", async () => {
  tab.app.issue.issueDetail.setPeekIssue({ workspaceSlug: "ws", projectId: "A", issueId: "old" });
  await render(<IssuePeekOverview hostScope="project-A" />);
  await render(<IssuePeekOverview hostScope="project-B" />);
  expect(tab.app.issue.issueDetail.peekIssue).toBeUndefined();
});
it("StrictMode reacquires a peek without clearing the user's selection", async () => {
  tab.app.issue.issueDetail.setPeekIssue({ workspaceSlug: "ws", projectId: "A", issueId: "old" });
  await render(
    <StrictMode>
      <IssuePeekOverview hostScope="project-A" />
    </StrictMode>
  );
  expect(tab.app.issue.issueDetail.peekIssue?.issueId).toBe("old");
});

it("a second mounted peek host neither duplicates nor erases the active selection", async () => {
  tab.app.issue.issueDetail.setPeekIssue({ workspaceSlug: "ws", projectId: "A", issueId: "old" });
  await render(<IssuePeekOverview key="one" hostScope="one" />);
  await render(
    <>
      <IssuePeekOverview key="one" hostScope="one" />
      <IssuePeekOverview key="two" hostScope="two" />
    </>
  );
  expect(tab.app.issue.issueDetail.peekIssue?.issueId).toBe("old");
  expect(element.querySelectorAll("button")).toHaveLength(1);
});
it("a changed route never renders the previous selection in the new host", async () => {
  tab.app.issue.issueDetail.setPeekIssue({ workspaceSlug: "ws", projectId: "A", issueId: "old" });
  await render(<IssuePeekOverview hostScope="one" />);
  rendered.length = 0;
  await render(<IssuePeekOverview hostScope="two" />);
  expect(rendered).not.toContain("peek-old");
});
it("old cleanup cannot clear a new host's replacement selection", async () => {
  tab.app.issue.issueDetail.setPeekIssue({ workspaceSlug: "ws", projectId: "A", issueId: "old" });
  await render(<IssuePeekOverview key="one" hostScope="one" />);
  await act(async () => {
    tab.app.issue.issueDetail.setPeekIssue({ workspaceSlug: "ws", projectId: "A", issueId: "new" });
    root.render(
      <SWRConfig value={{ provider: () => new Map() }}>
        <IssuePeekOverview key="two" hostScope="two" />
      </SWRConfig>
    );
  });
  expect(tab.app.issue.issueDetail.peekIssue?.issueId).toBe("new");
  expect(element.textContent).toContain("peek-new");
});
it("permission loss ends current contents and does not revive them after restoration", async () => {
  tab.app.issue.issueDetail.setPeekIssue({ workspaceSlug: "ws", projectId: "A", issueId: "old" });
  await render(<IssuePeekOverview hostScope="one" />);
  await act(async () => {
    await loadProjects(tab.nerve, tab.app.projectRoot.project, tab.workspace, []);
  });
  expect(element.textContent).toBe("");
  expect(tab.app.issue.issueDetail.peekIssue).toBeUndefined();
  await act(async () => {
    await loadProjects(tab.nerve, tab.app.projectRoot.project, tab.workspace, [tab.project]);
  });
  expect(element.textContent).toBe("");
});
it("session retirement hides and ends the peek immediately", async () => {
  tab.app.issue.issueDetail.setPeekIssue({ workspaceSlug: "ws", projectId: "A", issueId: "old" });
  await render(<IssuePeekOverview hostScope="one" />);
  await act(async () => tab.app.dispose());
  expect(element.textContent).toBe("");
  expect(tab.app.issue.issueDetail.peekIssue).toBeUndefined();
});

it("reopening the same issue retires the previous peek's modal payloads", async () => {
  tab.app.issue.issueDetail.setPeekIssue({ workspaceSlug: "ws", projectId: "A", issueId: "old" });
  await render(<IssuePeekOverview hostScope="one" />);
  const first = held.get("peek-old")!;
  await act(async () => openAll(first));
  await act(async () =>
    tab.app.issue.issueDetail.setPeekIssue({ workspaceSlug: "ws", projectId: "A", issueId: "old" })
  );
  expect(first.isAnyModalOpen).toBe(false);
  expect(held.get("peek-old")).not.toBe(first);
  expect(held.get("peek-old")!.isAnyModalOpen).toBe(false);
});
