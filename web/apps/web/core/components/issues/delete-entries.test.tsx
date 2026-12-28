// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { act, type ReactElement, type ReactNode } from "react";
import { MemoryRouter } from "react-router";
import { SWRConfig } from "swr";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { EIssuesStoreType } from "@nerve/types";
import { issueSelectionTab } from "@/components/core/modals/fake-issue-selection";
import { IssuesStoreContext } from "@/hooks/use-issue-layout-store";
import { json } from "@/lib/auth/fake-nerve";
import { issueDetailOf } from "@/store/issue/fake-issues";
import { accountOf } from "@/store/member/fake-users";
import { loadProject, preferencesOf, stateOf } from "@/store/project/fake-projects";
import type { RootStore } from "@/store/root.store";
import { seedAccount } from "@/store/user/fake-account";
import { IssueDetailHost } from "./detail-host";
import { SubIssuesListItem } from "./issue-detail-widgets/sub-issues/issues-list/list-item";
import { IssueListCommandHost } from "./issue-layouts/command-host";
import { BaseKanBanRoot } from "./issue-layouts/kanban/base-kanban-root";
import {
  ArchivedIssueQuickActions,
  ProjectIssueQuickActions,
  WorkItemDetailQuickActions,
} from "./issue-layouts/quick-action-dropdowns";
import { RelationIssueListItem } from "./relations/issue-list-item";

// Who is offered the deletion of a work item: its project's admins, and the member who created it, as nerve allows it;
// another member is offered none, in no menu, nor by the board's drop zone, which goes by the card dragged. And who is
// offered to edit or copy one, to archive a completed one or to restore an archived one: its project's admins and
// members. No one is offered any of them once the project is archived: its work items are there to be read. Real menus,
// stores and board; the browser's drag is the test's.

type Drop = Parameters<typeof import("@atlaskit/pragmatic-drag-and-drop/element/adapter").dropTargetForElements>[0];
type Drag = Parameters<typeof import("@atlaskit/pragmatic-drag-and-drop/element/adapter").draggable>[0];
const held = vi.hoisted(() => ({
  app: undefined as RootStore | undefined,
  drops: new Map<Element, Drop>(),
  drags: new Map<Element, Drag>(),
}));
vi.mock("@/hooks/store/store-context", async () => ({
  get rootStore() {
    return held.app;
  },
  StoreContext: (await import("react")).createContext<RootStore | undefined>(undefined),
}));
vi.mock("@/lib/auth/api-client", () => ({ tokenManager: { state: { loginId: "one" } }, publicClient: {} }));
vi.mock("@/lib/auth/use-session", () => ({ useSession: () => ({ status: "signed-in", loginId: "one" }) }));
vi.mock("react-router", async (original) => ({
  ...(await original<typeof import("react-router")>()),
  useParams: () => ({ workspaceSlug: "ws", projectId: "A" }),
}));
vi.mock("@nerve/i18n", () => import("@/lib/fake-i18n"));
vi.mock("@nerve/propel/toast", () => import("@/lib/fake-toast"));
vi.mock("@/components/core/render-if-visible-HOC", () => ({
  default: ({ children }: { children: ReactNode }) => children,
}));
vi.mock("@atlaskit/pragmatic-drag-and-drop-auto-scroll/element", () => ({ autoScrollForElements: () => () => {} }));
vi.mock("@atlaskit/pragmatic-drag-and-drop/element/adapter", async (original) => ({
  ...(await original<typeof import("@atlaskit/pragmatic-drag-and-drop/element/adapter")>()),
  dropTargetForElements: (options: Drop) => {
    held.drops.set(options.element, options);
    return () => held.drops.delete(options.element);
  },
  draggable: (options: Drag) => {
    held.drags.set(options.element, options);
    return () => held.drags.delete(options.element);
  },
}));

let tab: Awaited<ReturnType<typeof issueSelectionTab>>;
beforeEach(async () => {
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    }
  );
  tab = await issueSelectionTab();
  held.app = tab.app;
  held.drops.clear();
  held.drags.clear();
  await seedAccount(tab.nerve, tab.app.user, accountOf("alice"));
});
afterEach(async () => tab.close());

const ARCHIVED_AT = "2026-10-30T00:00:00Z";
/**
 * alice of role in A, archived or not itself, and the work items hers and theirs, created by alice and by another,
 * archived or not.
 */
async function caller(role: 5 | 15 | 20, archived = false, projectArchived = false) {
  const project = { ...tab.project, member_role: role, archived_at: projectArchived ? ARCHIVED_AT : null };
  await loadProject(tab.nerve, tab.app.projectRoot.project, project);
  const { issue } = tab.app;
  const items = [
    { ...issueDetailOf("hers"), created_by_id: "u-alice" },
    { ...issueDetailOf("theirs"), created_by_id: "u-bob" },
  ].map((one) => Object.assign(one, { archived_at: archived ? ARCHIVED_AT : null }));
  for (const item of items) issue.issues.acceptRead(item, issue.captureRead());
  return items;
}
const show = (children: ReactNode) =>
  tab.render(
    <SWRConfig value={{ provider: () => new Map() }}>
      <MemoryRouter>{children}</MemoryRouter>
    </SWRConfig>
  );
/** What the menu of the row drawn offers. */
async function offers(menu: ReactElement) {
  await show(menu);
  await act(async () => {
    document.querySelector<HTMLButtonElement>('button[aria-haspopup="menu"]')!.click();
    await vi.advanceTimersByTimeAsync(50);
  });
  // the open menu's, not those of the context menu beside it, which stays on the page closed, inert
  const items = [...document.querySelectorAll('[role="menuitem"]:not([inert] *)')].map(
    (item) => item.textContent ?? ""
  );
  expect(items.length).toBeGreaterThan(0);
  await show(null);
  return items;
}
const deletion = async (menu: ReactElement) => (await offers(menu)).some((item) => item.includes("delete"));

const noop = async () => {};
const actions = { parentRef: { current: null }, handleDelete: noop, handleArchive: noop, handleRestore: noop };
const crud = { spacingLeft: 0, openRowDialog: () => {}, subIssueOperations: {} as never };
const header = (issue: ReturnType<typeof issueDetailOf>) => <WorkItemDetailQuickActions issue={issue} {...actions} />;
/**
 * The menus of a work item, as their pages draw them, that go by the caller's role themselves: what each offers whoever
 * may write the work item, beside deleting it (writes), and what it offers everyone (reads).
 */
const written = [
  {
    menu: "a row of the project's list",
    archived: false,
    writes: ["common.actions.edit", "common.actions.make_a_copy", "common.actions.archive"],
    reads: ["common.actions.open_in_new_tab", "common.actions.copy_link"],
    of: (issue: ReturnType<typeof issueDetailOf>) => (
      <IssueListCommandHost>
        <ProjectIssueQuickActions issue={issue} {...actions} />
      </IssueListCommandHost>
    ),
  },
  {
    menu: "a row of the archive",
    archived: true,
    writes: ["common.actions.restore"],
    reads: ["common.actions.open_in_new_tab", "common.actions.copy_link"],
    of: (issue: ReturnType<typeof issueDetailOf>) => (
      <IssueListCommandHost>
        <ArchivedIssueQuickActions issue={issue} {...actions} readOnly />
      </IssueListCommandHost>
    ),
  },
  {
    menu: "the work item's own header",
    archived: false,
    writes: ["common.actions.make_a_copy", "common.actions.archive"],
    reads: ["common.actions.open_in_new_tab"],
    of: header,
  },
  {
    menu: "an archived work item's own header",
    archived: true,
    writes: ["common.actions.restore"],
    reads: ["common.actions.open_in_new_tab"],
    of: header,
  },
];
/** And those of the rows on a work item's own page, which tells them whether they are read-only. */
const menus = [
  ...written,
  {
    menu: "a sub-work item's row",
    archived: false,
    of: (issue: ReturnType<typeof issueDetailOf>) => (
      <IssueDetailHost workspaceSlug="ws" projectId="A" issueId={issue.id}>
        <SubIssuesListItem
          {...crud}
          workspaceSlug="ws"
          projectId="A"
          parentIssueId="parent"
          rootIssueId="parent"
          issueId={issue.id}
          renderSubIssues={() => null}
          canEdit
        />
      </IssueDetailHost>
    ),
  },
  {
    menu: "a related work item's row",
    archived: false,
    of: (issue: ReturnType<typeof issueDetailOf>) => (
      <IssueDetailHost workspaceSlug="ws" projectId="A" issueId={issue.id}>
        <RelationIssueListItem
          workspaceSlug="ws"
          issueId="source"
          relationKey="relates_to"
          relationIssueId={issue.id}
          disabled={false}
          openRowDialog={() => {}}
        />
      </IssueDetailHost>
    ),
  },
];
describe.each(menus)("the menu of $menu", ({ archived, of }) => {
  it.each([
    { who: "an admin", role: 20, own: true, others: true },
    { who: "a member", role: 15, own: true, others: false },
  ] as const)("offers $who the deletion of what he created: $own, of another's: $others", async (says) => {
    const [hers, theirs] = await caller(says.role, archived);
    expect([await deletion(of(hers!)), await deletion(of(theirs!))]).toEqual([says.own, says.others]);
  });
  it("offers an admin none once the project is archived", async () => {
    const [hers] = await caller(20, archived, true);
    expect(await deletion(of(hers!))).toBe(false);
  });
});

describe.each(written)("the menu of $menu", ({ archived, writes, reads, of }) => {
  it.each([
    { who: "an admin", role: 20, projectArchived: false, offered: writes },
    { who: "a member", role: 15, projectArchived: false, offered: writes },
    { who: "a guest", role: 5, projectArchived: false, offered: [] },
    { who: "an admin of a project archived itself", role: 20, projectArchived: true, offered: [] },
  ] as const)("offers $who, beside what reads it: $offered", async ({ role, projectArchived, offered }) => {
    const done = stateOf(tab.project, "Done", "completed", 1, { id: "state" });
    tab.nerve.respond = (call) => {
      if (call.path.endsWith("/states")) call.answer(json(200, { data: [done] }));
    };
    await tab.app.state.fetchProjectStates("A");
    const [, theirs] = await caller(role, archived, projectArchived);
    const items = (await offers(of(theirs!))).filter((item) => !item.includes("delete"));
    expect(items.toSorted()).toEqual([...offered, ...reads].toSorted());
  });
});

it.each([
  { who: "an admin", role: 20, own: true, others: true },
  { who: "a member", role: 15, own: true, others: false },
] as const)("the board offers $who to drop a card there to delete it: his $own, another's $others", async (says) => {
  const rows = await caller(says.role);
  tab.nerve.respond = (call) => {
    if (call.path === "/api/v0/projects/A/issues")
      call.answer(
        json(200, {
          total: 2,
          groups: [{ key: "state", total: 2, data: rows, next_cursor: null }],
        })
      );
    else if (call.path === "/api/v0/projects/A/states")
      call.answer(json(200, { data: [stateOf(tab.project, "Todo", "unstarted", 1, { id: "state" })] }));
    else if (call.path === "/api/v0/me/projects/A/preferences") call.answer(json(200, preferencesOf()));
  };
  await tab.app.state.fetchProjectStates("A");
  const filters = tab.app.issue.projectIssuesFilter;
  await act(async () => {
    const read = filters.fetchFilters("ws", "A");
    await vi.advanceTimersByTimeAsync(50);
    await read;
  });
  const display = filters.getIssueFilters("A")!.displayFilters!;
  Object.assign(display, { layout: "kanban", group_by: "state", order_by: "sort_order" });
  await show(
    <IssuesStoreContext.Provider value={EIssuesStoreType.PROJECT}>
      <IssueListCommandHost>
        <BaseKanBanRoot QuickActions={ProjectIssueQuickActions} />
      </IssueListCommandHost>
    </IssuesStoreContext.Provider>
  );
  await act(async () => vi.advanceTimersByTimeAsync(100));

  const zone = [...held.drops.values()].find((drop) => drop.getData?.({} as never).type === "DELETE")!;
  const banner = zone.element.firstElementChild!;
  expect(banner.textContent).toBe("issue.drag.drop_to_delete");
  const offered = async (id: string) => {
    const card = [...held.drags.values()].find((drag) => drag.getInitialData?.({} as never).id === id)!;
    expect(card, id).toBeDefined();
    const source = { element: card.element, data: card.getInitialData!({} as never) };
    await act(async () => card.onDragStart!({ source } as never));
    const shown = banner.classList.contains("opacity-100");
    const takes = zone.canDrop?.({ source } as never) ?? true;
    await act(async () => card.onDrop!({ source } as never));
    expect(banner.classList.contains("opacity-0")).toBe(true);
    expect(takes).toBe(shown);
    return shown;
  };
  expect([await offered("hers"), await offered("theirs")]).toEqual([says.own, says.others]);
});
