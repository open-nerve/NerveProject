// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
// Each place that opens the modal, as its page does: what it opens as (its title, its buttons, its project and whether
// that may be changed), what its submit sends, and what the page does then. A list's row and group open it in the tests
// of their pages (issue-layouts/roots), an intake's work item in its page's (intake/modals/accept.test.tsx). The
// callers, the modal, its form, the stores and HTTP are real; the lists whose rows ask for a dialog are stand-ins, and
// so are the dialog's shell and the editor.
import { act, createRef, useMemo, useSyncExternalStore, type ReactNode } from "react";
import { MemoryRouter } from "react-router";
import { SWRConfig } from "swr";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Draft, Issue, IssueDetail } from "@nerve/api-client";
import { EIssuesStoreType, type TListPageType } from "@nerve/types";
import { type } from "@/lib/fake-dom";
import { WhereaboutsContext } from "@/components/common/dialogs-of-place";
import { IntakeAcceptModal } from "@/components/intake/modals/accept";
import { IssueDetailWidgetModals } from "@/components/issues/issue-detail-widgets/issue-detail-widget-modals";
import { RelationsCollapsibleContent } from "@/components/issues/issue-detail-widgets/relations/content";
import { SubIssuesCollapsibleContent } from "@/components/issues/issue-detail-widgets/sub-issues/content";
import { WorkItemDetailQuickActions } from "@/components/issues/issue-layouts/quick-action-dropdowns/issue-detail";
import { DraftRow } from "@/components/issues/workspace-draft/fake-draft-row";
import { WorkspaceDraftEmptyState } from "@/components/issues/workspace-draft/empty-state";
import { WorkItemLevelModals } from "@/components/modals/work-item-level";
import { issueSelectionTab } from "@/components/core/modals/fake-issue-selection";
import { IssueDetailModals } from "@/hooks/issue-detail/detail-modals";
import { IssueDetailModalContext } from "@/hooks/store/use-issue-detail";
import { json, type Call } from "@/lib/auth/fake-nerve";
import { until } from "@/lib/auth/fake-time";
import { toasts } from "@/lib/fake-toast";
import type { RootStore } from "@/store/root.store";
import { draftOf, issueDetailOf } from "@/store/issue/fake-issues";
import { loadCycle, rowOf } from "@/store/planning/fake-cycles";
import { cycleOf, loadProjects, projectOf } from "@/store/project/fake-projects";
import { WorkspaceDraftHeader } from "../../../../app/(all)/[workspaceSlug]/(projects)/drafts/header";

const bound = vi.hoisted(() => ({
  app: undefined as RootStore | undefined,
  params: {} as Record<string, string>,
  isOnTheWay: false,
}));
const onRoute = vi.hoisted(() => (notify: () => void) => {
  window.addEventListener("routechange", notify);
  return () => window.removeEventListener("routechange", notify);
});
vi.mock("react-router", async (original) => ({
  ...(await original<typeof import("react-router")>()),
  useParams: () => useSyncExternalStore(onRoute, () => bound.params),
}));
const route = (now: Partial<typeof bound>) =>
  act(async () => {
    Object.assign(bound, now);
    window.dispatchEvent(new Event("routechange"));
  });
/** The user goes to another page, which has not come yet. */
const setOut = () => route({ isOnTheWay: true });
/** That page is there. */
const arrive = (params: Record<string, string>) =>
  route({ isOnTheWay: false, params: { workspaceSlug: "ws", ...params } });
/** The app's dialogs of a work item, told whether the user is on his way as WorkspaceDialogs tells them. */
function Commands() {
  const isOnTheWay = useSyncExternalStore(onRoute, () => bound.isOnTheWay);
  const value = useMemo(() => ({ isSettings: false, isOnTheWay }), [isOnTheWay]);
  return (
    <WhereaboutsContext.Provider value={value}>
      <WorkItemLevelModals />
    </WhereaboutsContext.Provider>
  );
}
vi.mock("@nerve/propel/emoji-icon-picker", () => ({ Logo: () => null }));
vi.mock("@nerve/ui", async (original) => ({
  ...(await original<typeof import("@nerve/ui")>()),
  ...(await import("./fake-dialog")).modal,
}));
vi.mock("@/components/editor/rich-text/editor", () => import("@/components/editor/fake-editor"));
const editing = (openRowDialog: (kind: "update", issue: Issue) => void) => (
  <button type="button" onClick={() => openRowDialog("update", bound.app!.issue.issues.getIssueById("row")!)}>
    edit the row
  </button>
);
vi.mock("@/components/issues/issue-detail-widgets/sub-issues/issues-list/root", () => ({
  SubIssuesListRoot: (props: { openRowDialog: (kind: "update", parentId: string, issue: Issue) => void }) =>
    editing((kind, issue) => props.openRowDialog(kind, "source", issue)),
}));
vi.mock("@/components/issues/relations/issue-list", () => ({
  RelationIssueList: (props: { openRowDialog: (kind: "update", issue: Issue) => void }) => editing(props.openRowDialog),
}));

let tab: Awaited<ReturnType<typeof issueSelectionTab>>;
const openWidget = vi.fn();
/** The dialogs of the work item's detail that shows its sub-work items and its relations. */
let modals: IssueDetailModals;
const DESCRIPTION = "<p>As nerve has it</p>";
const detailOf = (id: string, fields: Partial<IssueDetail> = {}): IssueDetail => ({
  ...issueDetailOf(id),
  description_html: DESCRIPTION,
  ...fields,
});
beforeEach(async () => {
  tab = await issueSelectionTab();
  bound.app = tab.app;
  Object.assign(bound, { params: { workspaceSlug: "ws", projectId: "A" }, isOnTheWay: false });
  openWidget.mockReset();
  modals = new IssueDetailModals(openWidget);
  modals.activate();
  await loadProjects(tab.nerve, tab.app.projectRoot.project, tab.workspace, [
    tab.project,
    projectOf("B", tab.workspace.id, { id: "B" }),
  ]);
  await tab.app.state.fetchProjectStates("A");
  for (const id of ["source", "row"]) tab.app.issue.issues.acceptRead(detailOf(id), tab.app.issue.captureRead());
  const states = tab.nerve.respond;
  tab.nerve.respond = (call) => {
    const issue = /^\/api\/v0\/issues\/([^/]+)$/.exec(call.path);
    if (call.method !== "GET") return;
    if (call.path.endsWith("/states")) states?.(call);
    else if (issue) call.answer(json(200, detailOf(issue[1]!)));
    else if (call.path.endsWith("/relations"))
      call.answer(
        json(200, {
          data: [
            { id: "relation", relation_type: "relates_to", issue: detailOf("row"), created_at: "2026-10-29T00:00:00Z" },
          ],
        })
      );
    else call.answer(json(200, { data: [], total: 0, next_cursor: null }));
  };
  tab.nerve.calls.length = 0;
});
afterEach(async () => tab.close());

const render = (children: ReactNode) =>
  tab.render(
    <SWRConfig value={{ provider: () => new Map() }}>
      <MemoryRouter>{children}</MemoryRouter>
    </SWRConfig>
  );
const form = () => document.querySelector<HTMLFormElement>('[role="dialog"] form');
const buttons = () => [...form()!.querySelectorAll<HTMLButtonElement>("button")];
/** Presses the button of the page, or the item of a row's menu, whose text is text. */
const choose = (text: string) =>
  act(async () =>
    [...document.querySelectorAll<HTMLElement>('button, [data-context-menu="true"] [role="menuitem"]')]
      .find((node) => node.textContent?.trim() === text)!
      .click()
  );
const FOOTER = new Set(["save", "update", "save_to_drafts", "add_to_project"]);
/**
 * What the modal says it is for, once its form may be sent: the buttons of its footer, in brackets the one that
 * submits, and after them the one that stands out.
 */
async function opened() {
  await until(() => !!form()?.querySelector('textarea[aria-label="description"]'), "the form");
  await until(() => buttons().find((button) => button.type === "submit")?.disabled === false, "the form's lists");
  const project = buttons().find((button) => button.textContent?.startsWith("common.project"));
  return {
    title: form()!.querySelector("h3")!.textContent,
    buttons: buttons()
      .filter((button) => FOOTER.has(button.textContent!.trim()))
      .map((button) => (button.type === "submit" ? `[${button.textContent}]` : button.textContent)),
    main: buttons().find((button) => button.className.includes("bg-accent-primary"))?.textContent,
    more: !!form()!.querySelector('[role="switch"][aria-label="create_more"]'),
    filesLater: form()!.textContent!.includes("content_files.draft.files_after_"),
    project: [project?.textContent?.replace("common.project: ", ""), project?.disabled ? "kept" : "may change"],
    description: form()!.querySelector<HTMLTextAreaElement>('textarea[aria-label="description"]')!.value,
  };
}
const name = (value: string) => type(form()!.querySelector<HTMLInputElement>("#name"), value);
const writes = () => tab.nerve.calls.filter((call) => call.method !== "GET");
/** What the button that submits says. */
const submits = () => buttons().find((button) => button.type === "submit")!.textContent;
/** Submits the form; gives the write it sends. */
async function sent(): Promise<Call> {
  const before = writes().length;
  await act(async () => form()!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })));
  await until(() => writes().length > before, "the write");
  return writes()[before]!;
}
async function answer(call: Call, response: Response) {
  await act(async () => {
    call.answer(response);
    await vi.advanceTimersByTimeAsync(50);
  });
}
const NEW = {
  buttons: ["[save]", "save_to_drafts"],
  main: "save",
  more: true,
  filesLater: true,
  description: "<p></p>",
};
const EDIT = {
  title: "update",
  buttons: ["[update]"],
  main: "update",
  more: false,
  filesLater: false,
  project: ["A", "kept"],
  description: DESCRIPTION,
};

it.each<{ page: string; type?: TListPageType; allowed?: string[]; project: string[]; in: string }>([
  { page: "any page", allowed: ["B"], project: ["B", "may change"], in: "B" },
  { page: "a cycle's page", type: EIssuesStoreType.CYCLE, project: ["A", "kept"], in: "A" },
])("the app opens it for a new work item, from $page in project $project", async (given) => {
  await render(<WorkItemLevelModals />);
  await act(async () => tab.app.commandPalette.toggleCreateIssueModal(true, given.type, given.allowed));
  expect(await opened()).toEqual({ ...NEW, title: "create_new_issue", project: given.project });
  await name("New");
  const create = await sent();
  expect([create.method, create.path, create.body]).toMatchObject([
    "POST",
    `/api/v0/projects/${given.in}/issues`,
    { name: "New" },
  ]);
  await answer(create, json(201, { ...detailOf("new"), project_id: given.in, name: "New" }));
  expect([form(), tab.app.commandPalette.isCreateIssueModalOpen]).toEqual([null, false]);
});

it.each([
  { parent: "source", reads: 1 },
  { parent: "row", reads: 0 },
])("a work item's page reads its sub-work items again $reads times once one of $parent is made there", async (made) => {
  const { issues } = tab.app.issue;
  issues.acceptRead(detailOf("source", { sequence_id: 7 }), tab.app.issue.captureRead());
  bound.params = { workspaceSlug: "ws", workItem: "A-7" };
  await render(<WorkItemLevelModals />);
  await act(async () => tab.app.commandPalette.toggleCreateIssueModal(true));
  await opened();
  await name("Sub");
  await answer(await sent(), json(201, detailOf("sub", { parent_id: made.parent })));
  expect(tab.nerve.to("/api/v0/issues/source/sub-issues")).toHaveLength(made.reads);
  expect(form()).toBeNull();
});

describe("the app's new work item, opened as the user is on the way to another page", () => {
  const palette = () => tab.app.commandPalette;
  const open = async (page?: TListPageType) => {
    await setOut();
    await act(async () => palette().toggleCreateIssueModal(true, page));
  };
  const title = () => form()?.querySelector<HTMLInputElement>("#name");

  it("closes there with nothing written in it", async () => {
    bound.params = { workspaceSlug: "ws" };
    await render(<Commands />);
    await open();
    await opened();
    await arrive({ projectId: "A" });
    expect([form(), palette().isCreateIssueModalOpen]).toEqual([null, false]);
  });
  it("stays there as it is with a title, though that be taken out again; and is made, said and closed there", async () => {
    bound.params = { workspaceSlug: "ws" };
    await render(<Commands />);
    await open();
    await opened();
    await name("New");
    const field = title();
    await arrive({ projectId: "B" });
    expect(title(), "the same field, with its caret").toBe(field);
    expect(field?.value).toBe("New");
    await name("");
    expect(title()).toBe(field);
    await name("Newer");
    const create = await sent();
    expect([create.path, create.body]).toMatchObject(["/api/v0/projects/A/issues", { name: "Newer" }]);
    await answer(create, json(201, { ...detailOf("new"), name: "Newer" }));
    expect(toasts).toMatchObject([{ type: "success", message: "issue_created_successfully" }]);
    expect([form(), palette().isCreateIssueModalOpen]).toEqual([null, false]);
  });
  it("closes on the page after with its title taken out", async () => {
    bound.params = { workspaceSlug: "ws" };
    await render(<Commands />);
    await open();
    await opened();
    await name("New");
    await arrive({ projectId: "A" });
    await name("");
    await arrive({});
    expect([form(), palette().isCreateIssueModalOpen]).toEqual([null, false]);
  });
  it.each(["made", "refused"])(
    "sent before the user is there, and %s after: it says so, and where it is refused stays",
    async (is) => {
      await render(<Commands />);
      await open();
      await opened();
      await name("New");
      const create = await sent();
      await arrive({});
      expect(title()?.value).toBe("New");
      await answer(create, is === "made" ? json(201, detailOf("new")) : json(403, { code: "forbidden" }));
      expect(toasts).toMatchObject([{ type: is === "made" ? "success" : "error" }]);
      expect(title()?.value).toBe(is === "made" ? undefined : "New");
    }
  );
  it("from a cycle's page is still of its project and of that cycle, whose lists nerve gives only there", async () => {
    const cycle = cycleOf(tab.project, "Now", { status: "current" });
    const normal = tab.nerve.respond;
    tab.nerve.respond = undefined;
    await loadCycle(tab.nerve, tab.app.planning.cycles, cycle);
    const held: Call[] = [];
    tab.nerve.respond = (call) =>
      call.path === "/api/v0/projects/A/cycles" ? void held.push(call) : void normal?.(call);
    bound.params = { workspaceSlug: "ws", projectId: "A", cycleId: cycle.id };
    await render(<Commands />);
    await open(EIssuesStoreType.CYCLE);
    await until(() => !!title(), "the form");
    await name("New");
    await until(() => held.length > 0, "the cycles' read");
    await arrive({ projectId: "B" });
    await Promise.all(held.map((call) => answer(call, json(200, { data: [rowOf(cycle)] }))));
    expect(await opened()).toMatchObject({ project: ["A", "kept"] });
    const create = await sent();
    expect([create.path, create.body]).toMatchObject([
      "/api/v0/projects/A/issues",
      { name: "New", cycle_id: cycle.id },
    ]);
  });
  it("made of the work item whose page the user is on by then, has that read its sub-work items again", async () => {
    tab.app.issue.issues.acceptRead(detailOf("source", { sequence_id: 7 }), tab.app.issue.captureRead());
    await render(<Commands />);
    await open();
    await opened();
    await name("Sub");
    const create = await sent();
    await arrive({ workItem: "A-7" });
    await answer(create, json(201, detailOf("sub", { parent_id: "source" })));
    expect(tab.nerve.to("/api/v0/issues/source/sub-issues")).toHaveLength(1);
  });
  it.each([
    { from: "the page it was opened on", go: async () => {} },
    { from: "the page it came to with him", go: () => arrive({ projectId: "B" }) },
  ])("sent, and only then left for another page, from $from: closes there and says nothing", async ({ from, go }) => {
    await render(<Commands />);
    if (from === "the page it was opened on") await act(async () => palette().toggleCreateIssueModal(true));
    else await open();
    await opened();
    await name("New");
    await go();
    const create = await sent();
    await setOut();
    await arrive({});
    expect([form(), palette().isCreateIssueModalOpen]).toEqual([null, false]);
    await answer(create, json(201, detailOf("new")));
    expect(toasts).toEqual([]);
  });
});

it("a work item's sub-work items open it for a new one, of its project alone, and show it then", async () => {
  modals.openSubIssueDialog("create", "source");
  await render(
    <IssueDetailModalContext.Provider value={modals}>
      <IssueDetailWidgetModals workspaceSlug="ws" projectId="A" issueId="source" />
    </IssueDetailModalContext.Provider>
  );
  expect(await opened()).toEqual({ ...NEW, title: "create_new_issue", project: ["A", "kept"] });
  await name("Sub");
  const create = await sent();
  expect([create.path, create.body]).toMatchObject(["/api/v0/projects/A/issues", { name: "Sub", parent_id: "source" }]);
  expect(openWidget).not.toHaveBeenCalled();
  await answer(create, json(201, { ...detailOf("sub"), name: "Sub", parent_id: "source" }));
  expect([openWidget.mock.calls, form(), modals.subIssueDialog]).toEqual([[["sub-work-items"]], null, null]);
});

it.each([
  {
    of: "sub-work item",
    list: () => (
      <SubIssuesCollapsibleContent
        {...{ workspaceSlug: "ws", projectId: "A", parentIssueId: "source", disabled: false }}
      />
    ),
  },
  {
    of: "related work item",
    list: () => (
      <RelationsCollapsibleContent
        {...{ workspaceSlug: "ws", issueId: "source", disabled: false }}
        relations={tab.app.issue.issueDetail.relation.getRelationsByIssueId("source")!}
      />
    ),
  },
])("the row of a $of opens it for an edit, its description read then", async ({ list }) => {
  const { subIssues, relation } = tab.app.issue.issueDetail;
  await act(async () => {
    await subIssues.fetchSubIssues("ws", "A", "source");
    await relation.fetchRelations("ws", "A", "source");
  });
  await render(<IssueDetailModalContext.Provider value={modals}>{list()}</IssueDetailModalContext.Provider>);
  tab.nerve.calls.length = 0;
  await choose("edit the row");
  expect(await opened()).toEqual(EDIT);
  expect(tab.nerve.to("/api/v0/issues/row").map((call) => call.method)).toEqual(["GET"]);
  await name("Renamed");
  const change = await sent();
  expect([change.method, change.path, change.body]).toEqual(["PATCH", "/api/v0/issues/row", { name: "Renamed" }]);
  expect(submits()).toBe("updating");
  await answer(change, json(200, detailOf("row", { name: "Renamed" })));
  expect([form(), modals.isEditIssueModalOpen]).toEqual([null, false]);
});

it("a work item's own menu opens it for a copy, of its project alone, made as the project's page makes one", async () => {
  // its preview on the page of a cycle under way, which the work item is not in: nor is the copy
  const cycle = cycleOf(tab.project, "Now", { status: "current" });
  const normal = tab.nerve.respond;
  tab.nerve.respond = undefined;
  await loadCycle(tab.nerve, tab.app.planning.cycles, cycle);
  tab.nerve.respond = normal;
  bound.params = { workspaceSlug: "ws", projectId: "A", cycleId: cycle.id };
  await render(
    <WorkItemDetailQuickActions
      issue={tab.app.issue.issues.getIssueById("row")!}
      handleDelete={async () => {}}
      parentRef={createRef()}
    />
  );
  tab.nerve.calls.length = 0;
  await choose("common.actions.make_a_copy");
  expect(await opened()).toEqual({
    ...NEW,
    title: "create_new_issue",
    project: ["A", "kept"],
    description: DESCRIPTION,
  });
  expect(tab.nerve.to("/api/v0/issues/row"), "the menu's work item has its description").toEqual([]);
  const create = await sent();
  expect([create.path, create.body]).toMatchObject([
    "/api/v0/projects/A/issues",
    { name: "common.copy_name", description_html: DESCRIPTION },
  ]);
  expect(create.body).not.toHaveProperty("cycle_id");
  await answer(create, json(201, detailOf("copy")));
  expect(form()).toBeNull();
});

const DRAFTS = "/api/v0/workspaces/ws/drafts";
const NEW_DRAFT = {
  title: "create_a_draft",
  buttons: ["[save_to_drafts]"],
  main: "save_to_drafts",
  more: true,
  filesLater: true,
};
it.each([
  { place: "the drafts' header", page: <WorkspaceDraftHeader />, button: "workspace_draft_issues.draft_an_issue" },
  {
    place: "the drafts, none yet",
    page: <WorkspaceDraftEmptyState workspaceSlug="ws" />,
    button: "workspace_empty_state.drafts.cta_primary",
  },
])("$place opens it for a new draft, of no project", async ({ page, button }) => {
  bound.params = { workspaceSlug: "ws" };
  await render(page);
  await choose(button);
  expect(await opened()).toMatchObject({ ...NEW_DRAFT, project: [expect.any(String), "may change"] });
  const create = await sent();
  expect([create.method, create.path, create.body]).toMatchObject(["POST", DRAFTS, { project_id: null }]);
  await answer(create, json(201, draftOf("new")));
  expect(form()).toBeNull();
});

/** The drafts nerve lists. */
let drafts: Draft[];
/** The drafts' page's row of a draft of project A, whose payload holds a label the tab does not know. */
async function draftRow(): Promise<Draft> {
  bound.params = { workspaceSlug: "ws" };
  const draft: Draft = {
    ...draftOf("d", tab.workspace.id),
    project_id: "A",
    payload: { name: "Draft", description_html: "<p>Drafted</p>", label_ids: ["gone"] },
  };
  drafts = [draft];
  const normal = tab.nerve.respond;
  tab.nerve.respond = (call) =>
    call.method === "GET" && call.path === DRAFTS
      ? call.answer(json(200, { data: drafts, total: drafts.length, next_cursor: null }))
      : normal?.(call);
  await act(async () => void (await tab.app.issue.workspaceDraftIssues.fetchIssues("ws")));
  await render(<DraftRow draftId="d" />);
  tab.nerve.calls.length = 0;
  return draft;
}
const STORED = {
  title: "update",
  more: false,
  filesLater: false,
  project: ["A", "may change"],
  description: "<p>Drafted</p>",
};

it("a draft's row opens it for the draft, which its submit saves", async () => {
  const draft = await draftRow();
  await choose("common.actions.edit");
  expect(await opened()).toEqual({ ...STORED, buttons: ["[update]"], main: "update" });
  await name("Again");
  const save = await sent();
  const payload = { ...draft.payload, name: "Again" };
  const body = { payload, base_updated_at: draft.updated_at };
  expect([save.method, save.path, save.body]).toEqual(["PATCH", "/api/v0/drafts/d", body]);
  expect(submits()).toBe("updating");
  await answer(save, json(200, { ...draft, payload }));
  expect(form()).toBeNull();
});

it("a draft's row opens it to publish the draft too, which its button saves and publishes", async () => {
  const draft = await draftRow();
  await choose("move_to_project");
  expect(await opened()).toEqual({ ...STORED, buttons: ["[update]", "add_to_project"], main: "add_to_project" });
  await choose("add_to_project");
  await until(() => writes().length === 1, "the save");
  expect([writes()[0]!.method, writes()[0]!.path]).toEqual(["PATCH", "/api/v0/drafts/d"]);
  await answer(writes()[0]!, json(200, draft));
  await until(() => writes().length === 2, "the publish");
  expect([writes()[1]!.method, writes()[1]!.path]).toEqual(["POST", "/api/v0/drafts/d/publish"]);
  drafts = [];
  await answer(writes()[1]!, json(201, detailOf("published")));
  expect(form()).toBeNull();
});

it("a draft's row opens it for a copy of the draft, with all it holds, in its project", async () => {
  const draft = await draftRow();
  await choose("common.actions.make_a_copy");
  expect(await opened()).toEqual({ ...STORED, ...NEW_DRAFT });
  const create = await sent();
  expect([create.path, create.body]).toEqual([
    DRAFTS,
    { project_id: "A", payload: { ...draft.payload, name: "common.copy_name" } },
  ]);
  await answer(create, json(201, { ...draft, id: "copy" }));
  expect(form()).toBeNull();
});

it("an intake opens it to accept a work item, then links to it", async () => {
  const calls: string[] = [];
  const close = vi.fn(() => void calls.push("close"));
  await render(
    <IntakeAcceptModal
      projectId="A"
      detail={detailOf("row", { name: "Asked" })}
      accepted={false}
      onAccept={async () => void calls.push("accept")}
      onClose={close}
    />
  );
  expect(await opened()).toEqual({
    ...EDIT,
    title: "intake_issue.actions.move",
    buttons: ["[add_to_project]"],
    main: "add_to_project",
  });
  await name("Taken");
  const change = await sent();
  expect(calls, "accepted before the change is sent").toEqual(["accept"]);
  expect([change.method, change.path, change.body]).toEqual(["PATCH", "/api/v0/issues/row", { name: "Taken" }]);
  expect(submits()).toBe("adding");
  await answer(change, json(200, detailOf("row", { name: "Taken" })));
  expect(calls).toEqual(["accept", "close"]);
  expect(toasts).toEqual([expect.objectContaining({ type: "success", actionItems: expect.anything() })]);
});
