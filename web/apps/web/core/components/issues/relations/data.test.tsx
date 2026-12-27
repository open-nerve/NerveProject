// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { IssueDetailHost } from "../detail-host";
import React, { act, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { LoadingOutline } from "@makeplane/propel/icons";
import { beforeEach, afterEach, expect, it, vi } from "vitest";
import { configure } from "mobx";
import type { Issue } from "@nerve/api-client";
import type { IssuesModalProps } from "../issue-modal/modal";
import { issueDetailOf, issueStoreTab } from "@/store/issue/fake-issues";
import { SessionChangedError } from "@/lib/auth/token-manager";
import { track, until } from "@/lib/auth/fake-time";
import { json, problem } from "@/lib/auth/fake-nerve";
import { RelationsCollapsibleContent } from "../issue-detail-widgets/relations/content";
import { RelationIssueListItem } from "./issue-list-item";
import { loadProjects, projectOf } from "@/store/project/fake-projects";
import { SubIssuesCollapsibleContent } from "../issue-detail-widgets/sub-issues/content";
import { SubIssuesListItem } from "../issue-detail-widgets/sub-issues/issues-list/list-item";
import { useSubIssueOperations } from "../issue-detail-widgets/sub-issues/helper";
import { IssueDetailRoot } from "../issue-detail/root";

configure({ safeDescriptors: false });
const binding = vi.hoisted(() => ({ tab: undefined as Awaited<ReturnType<typeof issueStoreTab>> | undefined }));
vi.stubGlobal("localStorage", { getItem: () => null, setItem: () => {}, removeItem: () => {} });
vi.mock("@/lib/auth/api-client", () => ({ tokenManager: { state: { loginId: "one" } }, publicClient: {} }));
vi.mock("@/hooks/store/store-context", () => ({ rootStore: undefined }));
vi.mock("@nerve/i18n", () => import("@/lib/fake-i18n"));
vi.mock("@nerve/propel/toast", () => import("@/lib/fake-toast"));
vi.mock("@/hooks/store/use-issue-detail", async (original) => ({
  ...(await original<typeof import("@/hooks/store/use-issue-detail")>()),
  useIssueDetail: () => binding.tab!.app.issue.issueDetail,
}));
vi.mock("@/hooks/store/use-project", () => ({ useProject: () => binding.tab!.app.projectRoot.project }));
vi.mock("@/hooks/store/user", () => ({ useUserPermissions: () => binding.tab!.app.user.permission }));
vi.mock("react-router", () => ({ useNavigate: () => () => {} }));
vi.mock("../issue-detail/main-content", () => ({ IssueMainContent: () => <div data-detail>Detail content</div> }));
vi.mock("../issue-detail/sidebar", () => ({ IssueDetailsSidebar: () => null }));
vi.mock("../peek-overview", () => ({ IssuePeekOverview: () => null }));
vi.mock("@/components/empty-state/not-found-state", () => ({
  NotFoundState: () => <div data-empty>Missing issue</div>,
}));
vi.mock("@/hooks/use-platform-os", () => ({ usePlatformOS: () => ({ isMobile: false }) }));
vi.mock("@/components/issues/peek-overview/use-issue-peek-overview-redirection", () => ({
  default: () => ({ handleRedirection: () => {} }),
}));
vi.mock("../issue-detail/issue-identifier", () => ({ IssueIdentifier: () => null }));
vi.mock("./properties", () => ({ RelationIssueProperty: () => null }));
vi.mock("../issue-detail-widgets/sub-issues/issues-list/root", () => ({
  SubIssuesListRoot: () => <div data-subitems>Loaded children</div>,
}));
vi.mock("@makeplane/propel/components/tooltip", () => ({
  Tooltip: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));
vi.mock("@nerve/ui", () => ({
  ControlLink: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  CustomMenu: Object.assign(({ children }: { children: React.ReactNode }) => <div>{children}</div>, {
    MenuItem: ({
      children,
      onClick,
    }: {
      children: React.ReactNode;
      onClick: React.MouseEventHandler<HTMLButtonElement>;
    }) => <button onClick={onClick}>{children}</button>,
  }),
}));
vi.mock("@makeplane/propel/components/collapsible", () => ({
  Collapsible: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));
vi.mock("../issue-detail-widgets/sub-issues/issues-list/properties", () => ({
  SubIssuesListItemProperties: () => null,
}));
vi.mock("../delete-issue-modal", () => ({ DeleteIssueModal: () => null }));
vi.mock("./issue-list", () => ({
  RelationIssueList: ({ openRowDialog }: { openRowDialog: (kind: string, issue: Issue) => void }) => (
    <button onClick={() => openRowDialog("update", binding.tab!.app.issue.issues.getIssueById("target")!)}>
      Edit target
    </button>
  ),
}));
// The child modal boundary emits a confirmed entity, as its onSubmit contract promises.
// The actual parent consumer must not turn that notification into another write.
vi.mock("../issue-modal/modal", () => ({
  CreateUpdateIssueModal: (props: IssuesModalProps) => {
    const [error, setError] = useState(false);
    const submit = async () => {
      try {
        const answer = await binding.tab!.app.issue.writes.updateIssue(
          "target",
          () => ({ name: "Edited title" }),
          undefined,
          binding.tab!.app.issue.scope("ws", "A")
        );
        if (!props.isDraft) await props.onSubmit?.(answer);
        props.onClose();
      } catch {
        setError(true);
      }
    };
    return (
      <div role="dialog">
        <input aria-label="name" defaultValue="Edited title" />
        <button onClick={() => void submit()}>Save</button>
        {error && <span role="alert">refused</span>}
      </div>
    );
  },
}));
let renderer: Root;
let container: HTMLElement;
beforeEach(async () => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  vi.useFakeTimers();
  binding.tab = await issueStoreTab();
  const { app, nerve } = binding.tab;
  for (const id of ["source", "target"]) app.issue.issues.acceptRead(issueDetailOf(id), app.issue.captureRead());
  vi.spyOn(app.issue.issueDetail.activity, "fetchActivities").mockResolvedValue([]);
  nerve.respond = (call) => {
    if (call.path.endsWith("/relations"))
      call.answer(
        json(200, {
          data: [
            {
              id: "relation",
              relation_type: "blocking",
              issue: issueDetailOf("target"),
              created_at: "2026-10-29T00:00:00Z",
            },
          ],
        })
      );
  };
  await app.issue.issueDetail.relation.fetchRelations("ws", "A", "source");
  nerve.calls.length = 0;
  container = document.createElement("div");
  document.body.append(container);
  renderer = createRoot(container);
  const renderLeaf = renderer.render.bind(renderer);
  renderer.render = (children) =>
    renderLeaf(
      <IssueDetailHost workspaceSlug="ws" projectId="A" issueId="source">
        {children}
      </IssueDetailHost>
    );
  await act(async () =>
    renderer.render(<RelationsCollapsibleContent workspaceSlug="ws" issueId="source" disabled={false} />)
  );
  await act(async () => (container.querySelector("button") as HTMLButtonElement).click());
});
afterEach(async () => {
  await act(async () => renderer?.unmount());
  container?.remove();
  binding.tab?.app.dispose();
  vi.restoreAllMocks();
  vi.useRealTimers();
});
const save = () => [...container.querySelectorAll("button")].find((button) => button.textContent === "Save")!.click();
it("submitsOneMutationFromTheRelationEditor", async () => {
  const { nerve } = binding.tab!;
  await act(async () => save());
  expect(nerve.calls.map((call) => [call.method, call.path, call.body])).toEqual([
    ["PATCH", "/api/v0/issues/target", { name: "Edited title" }],
  ]);
  await act(async () =>
    nerve.calls[0]!.answer(
      json(200, { ...issueDetailOf("target"), name: "Edited title", updated_at: "2026-10-29T00:00:00Z" })
    )
  );
  expect(nerve.calls.filter((call) => call.method === "PATCH")).toHaveLength(1);
  expect(container.querySelector('[role="dialog"]')).toBeNull();
});
it("keeps the editor's input on a refused mutation", async () => {
  const { nerve } = binding.tab!;
  await act(async () => save());
  await act(async () => nerve.calls[0]!.answer(problem(403, "forbidden")));
  expect(container.querySelector<HTMLInputElement>("input")?.value).toBe("Edited title");
  expect(container.querySelector('[role="alert"]')?.textContent).toBe("refused");
  expect(nerve.calls).toHaveLength(1);
});
it("offers a working read-only retry when confirmed relations make endpoint details uncertain", async () => {
  const { app, nerve } = binding.tab!;
  nerve.respond = undefined;
  let saving!: Promise<void>;
  await act(async () => {
    saving = app.issue.issueDetail.relation.createRelation("ws", "A", "source", "blocking", ["target"]);
  });
  await act(async () =>
    nerve.calls[0]!.answer(
      json(200, {
        data: [
          {
            id: "relation",
            relation_type: "blocking",
            issue: issueDetailOf("target"),
            created_at: "2026-10-29T00:00:00Z",
          },
        ],
      })
    )
  );
  await act(async () => {
    nerve.to("/api/v0/issues/source")[0]!.answer(problem(500, "unavailable"));
    nerve.to("/api/v0/issues/target")[0]!.answer(problem(500, "unavailable"));
    await saving;
  });
  expect(app.issue.issues.getIssueById("source")).toBeUndefined();
  expect(container.querySelector('[role="alert"]')).not.toBeNull();
  const retry = [...container.querySelectorAll("button")].find((button) => button.textContent === "common.retry")!;
  await act(async () => retry.click());
  expect(nerve.to("/api/v0/issues/source")).toHaveLength(2);
  await act(async () => {
    nerve.to("/api/v0/issues/source")[1]!.answer(json(200, issueDetailOf("source")));
    nerve.to("/api/v0/issues/target")[1]!.answer(json(200, issueDetailOf("target")));
  });
  expect(nerve.calls.filter((call) => call.method === "POST")).toHaveLength(1);
  expect(container.querySelector('[role="alert"]')).toBeNull();
});
it("the actual cross-project row removes its relation in the source project's scope", async () => {
  const { app, nerve, project, workspace } = binding.tab!;
  await act(async () =>
    loadProjects(nerve, app.projectRoot.project, workspace, [project, projectOf("B", workspace.id, { id: "B" })])
  );
  nerve.respond = (call) => {
    if (call.method === "GET" && call.path.endsWith("/relations"))
      call.answer(
        json(200, {
          data: [
            {
              id: "relation-cross",
              relation_type: "blocking",
              issue: issueDetailOf("cross", "B"),
              created_at: "2026-10-29T00:00:00Z",
            },
          ],
        })
      );
    if (call.path === "/api/v0/workspaces/ws/states" || /\/projects\/B\/(members|labels)$/.test(call.path))
      call.answer(json(200, { data: [] }));
  };
  await act(async () => app.issue.issueDetail.relation.fetchRelations("ws", "A", "source"));
  nerve.calls.length = 0;
  await act(async () =>
    renderer.render(
      <RelationIssueListItem
        workspaceSlug="ws"
        issueId="source"
        relationKey="blocking"
        relationIssueId="cross"
        disabled={false}
        openRowDialog={() => {}}
      />
    )
  );
  const button = [...container.querySelectorAll("button")].find(
    (item) => item.textContent === "common.actions.remove_relation"
  )!;
  await act(async () => button.click());
  expect(nerve.calls.map((call) => [call.method, call.path])).toEqual([
    ["DELETE", "/api/v0/issue-relations/relation-cross"],
  ]);
  await act(async () => nerve.calls[0]!.answer(problem(403, "forbidden")));
  expect(app.issue.issueDetail.relation.getRelationsByIssueId("source")?.blocking).toEqual(["cross"]);
});
function prepareDetailReads() {
  const { nerve } = binding.tab!;
  nerve.respond = (call) => {
    if (call.path === "/api/v0/projects/A/states") call.answer(json(200, { data: [] }));
    if (call.path === "/api/v0/issues/source") call.answer(json(200, issueDetailOf("source")));
    if (/\/issues\/source\/(reactions|links|comments|relations)$/.test(call.path))
      call.answer(json(200, { data: [], next_cursor: null }));
  };
}
async function loadDetailChildren() {
  const { app, nerve } = binding.tab!;
  const path = "/api/v0/issues/source/sub-issues";
  const before = nerve.to(path).length;
  const promise = app.issue.issueDetail.issue.fetchIssue("ws", "A", "source");
  const result = track(promise);
  await until(() => nerve.to(path).length > before || result.settled, "detail-owned child read");
  expect(result.settled).toBe(false);
  expect(nerve.to(path)).toHaveLength(before + 1);
  return { promise };
}
it("a failed child read offers retry and displays the children after that read succeeds", async () => {
  const { nerve } = binding.tab!;
  prepareDetailReads();
  // The page's real detail loader owns initial resource reads; the widget owns display and retry.
  const initial = await loadDetailChildren();
  const rejected = expect(initial.promise).rejects.toMatchObject({ status: 500 });
  await act(async () =>
    renderer.render(
      <SubIssuesCollapsibleContent workspaceSlug="ws" projectId="A" parentIssueId="source" disabled={false} />
    )
  );
  expect(nerve.to("/api/v0/issues/source/sub-issues")).toHaveLength(1);
  await act(async () => nerve.to("/api/v0/issues/source/sub-issues")[0]!.answer(problem(500, "unavailable")));
  await rejected;
  expect(container.querySelector('[role="alert"]')).not.toBeNull();
  expect(container.querySelector("[data-subitems]")).toBeNull();
  await act(async () =>
    [...container.querySelectorAll("button")].find((item) => item.textContent === "common.retry")!.click()
  );
  await act(async () =>
    nerve
      .to("/api/v0/issues/source/sub-issues")[1]!
      .answer(json(200, { data: [{ ...issueDetailOf("target"), parent_id: "source" }] }))
  );
  expect(container.querySelector('[role="alert"]')).toBeNull();
  expect(container.querySelector("[data-subitems]")).not.toBeNull();
  expect(nerve.to("/api/v0/issues/source/sub-issues")).toHaveLength(2);
});
it("the real detail host still offers resource retry while its canonical issue is awaiting verification", async () => {
  const { app, nerve } = binding.tab!;
  nerve.respond = undefined;
  await act(async () => renderer.render(<IssueDetailRoot workspaceSlug="ws" projectId="A" issueId="source" />));
  let saving!: Promise<void>;
  await act(async () => {
    saving = app.issue.issueDetail.relation.createRelation("ws", "A", "source", "blocking", ["target"]);
  });
  await act(async () =>
    nerve.calls[0]!.answer(
      json(200, {
        data: [
          {
            id: "relation",
            relation_type: "blocking",
            issue: issueDetailOf("target"),
            created_at: "2026-10-29T00:00:00Z",
          },
        ],
      })
    )
  );
  await act(async () => {
    nerve.to("/api/v0/issues/source")[0]!.answer(problem(500, "unavailable"));
    nerve.to("/api/v0/issues/target")[0]!.answer(problem(500, "unavailable"));
    await saving;
  });
  expect(container.querySelector('[role="alert"]')).not.toBeNull();
  expect(container.querySelector("[data-empty]")).toBeNull();
  await act(async () =>
    [...container.querySelectorAll("button")].find((item) => item.textContent === "common.retry")!.click()
  );
  await act(async () => {
    nerve.to("/api/v0/issues/source")[1]!.answer(json(200, issueDetailOf("source")));
    nerve.to("/api/v0/issues/target")[1]!.answer(json(200, issueDetailOf("target")));
  });
  expect(container.querySelector("[data-detail]")).not.toBeNull();
  expect(nerve.calls.filter((call) => call.method === "POST")).toHaveLength(1);
});

it.each(["old-first", "new-first"])(
  "reopening a child tree follows the current detail read without restarting it (%s)",
  async (order) => {
    const { nerve } = binding.tab!;
    prepareDetailReads();
    const initial = await loadDetailChildren();
    const stale = expect(initial.promise).rejects.toBeInstanceOf(SessionChangedError);
    const view = (
      <SubIssuesCollapsibleContent workspaceSlug="ws" projectId="A" parentIssueId="source" disabled={false} />
    );
    await act(async () => renderer.render(view));
    const path = "/api/v0/issues/source/sub-issues";
    expect(nerve.to(path)).toHaveLength(1);
    await act(async () => renderer.render(null));
    const current = await loadDetailChildren();
    await act(async () => renderer.render(view));
    expect(nerve.to(path)).toHaveLength(2);
    const answer = (index: number) => act(async () => nerve.to(path)[index]!.answer(json(200, { data: [] })));
    if (order === "old-first") {
      await answer(0);
      expect(container.querySelector("[data-subitems]")).toBeNull();
      await answer(1);
    } else {
      await answer(1);
      await answer(0);
    }
    await stale;
    await current.promise;
    expect(container.querySelector("[data-subitems]")).not.toBeNull();
    expect(nerve.to(path)).toHaveLength(2);
  }
);

function ChildRow() {
  const operations = useSubIssueOperations("ws", "A", "source");
  return (
    <SubIssuesListItem
      workspaceSlug="ws"
      projectId="A"
      parentIssueId="source"
      rootIssueId="source"
      issueId="target"
      spacingLeft={0}
      canEdit
      openRowDialog={() => {}}
      subIssueOperations={operations}
      renderSubIssues={() => null}
    />
  );
}
it("a reopened child row has its own loader and an older read cannot release the current one", async () => {
  const { app, nerve } = binding.tab!;
  app.issue.issues.acceptRead({ ...issueDetailOf("target"), sub_issues_count: 1 }, app.issue.captureRead());
  nerve.respond = (call) => {
    if (call.path === "/api/v0/projects/A/states") call.answer(json(200, { data: [] }));
    if (call.path === "/api/v0/issues/target")
      call.answer(json(200, { ...issueDetailOf("target"), sub_issues_count: 1 }));
  };
  const chevron = () => container.querySelector<HTMLButtonElement>('button[aria-label="common.sub_work_items"]');
  await act(async () => renderer.render(<ChildRow />));
  await act(async () => chevron()!.click());
  const path = "/api/v0/issues/target/sub-issues";
  expect(nerve.to(path)).toHaveLength(1);
  await act(async () => renderer.render(null));
  await act(async () => renderer.render(<ChildRow />));
  expect(chevron()).not.toBeNull();
  await act(async () => chevron()!.click());
  expect(nerve.to(path)).toHaveLength(2);
  const turning = chevron()!.querySelector(".animate-spin");
  expect(turning?.innerHTML).toBe(renderToStaticMarkup(<LoadingOutline />).replace(/^<svg[^>]*>|<\/svg>$/g, ""));
  await act(async () => nerve.to(path)[0]!.answer(json(200, { data: [] })));
  expect([chevron()!.getAttribute("aria-busy"), chevron()!.getAttribute("aria-expanded")]).toEqual(["true", "false"]);
  await act(async () => nerve.to(path)[1]!.answer(json(200, { data: [] })));
  expect(chevron()?.getAttribute("aria-expanded")).toBe("true");
});
