// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
// A draft's cycle and modules in its form (M6 P7a spec 2.8, R6, R17; re-72 F6). The form shows those the draft holds,
// an ended cycle and an archived module too; what the form changed of them goes as a draft keeps them: no cycle as no
// key (never null, never ""), no module as an empty set, which is how a draft's modules are taken out (left out, the
// set it held would stay). A draft moved to another project leaves them, and its state, parent, assignees and labels,
// all its project's, whatever it held as the form saved it: nerve refuses to publish one that names another project's.
// One of no project keeps, of its assignees and labels, those its first project has.
// nerve's refusal to publish it names the cycle or a module under its field; one that names neither is said; either way
// the draft stays, a copy's draft too. The modal, the form and its fields, the stores and HTTP are real.
import { act } from "react";
import { SWRConfig } from "swr";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { Draft, DraftCreate, DraftUpdate, IssueCreate, IssueDraftPayload, Project } from "@nerve/api-client";
import { EIssuesStoreType } from "@nerve/types";
import { button, click, type } from "@/lib/fake-dom";
import { StoreContext } from "@/hooks/store/store-context";
import { contentAssetOf } from "@/store/asset/fake-assets";
import { rowOf } from "@/store/planning/fake-cycles";
import { moduleRowOf } from "@/store/planning/fake-modules";
import { membershipOf } from "@/store/member/workspace/fake-members";
import {
  cycleOf,
  labelOf,
  loadProjects,
  moduleOf,
  projectMemberOf,
  projectOf,
  stateOf,
} from "@/store/project/fake-projects";
import { json, problem, type Call } from "@/lib/auth/fake-nerve";
import { toasts } from "@/lib/fake-toast";
import { draftInput } from "@/lib/draft-input";
import { cycleField, form, moduleField, pickFrom } from "../issue-layouts/roots/fake-planning-page";
import { editor } from "../fake-body-images";
import { CreateUpdateIssueModalBase } from "./base";
import { draftPayloadFields } from "./draft-form";
import { fieldRefused, refusedAs } from "./fake-dialog";
import { draftFilesTab } from "./fake-draft-files";
import type { IssuesModalProps } from "./modal";
import type { IssueModalMode } from "./mode";
import type { IssueFormField } from "./types";

type Tab = Awaited<ReturnType<typeof draftFilesTab>>;
const m = vi.hoisted(() => ({ projects: [] as string[], tab: undefined as unknown }));
vi.mock("@nerve/i18n", () => import("@/lib/fake-i18n-values"));
vi.mock("@/components/editor/rich-text/editor", () => import("@/components/editor/rich-text/editor-implementation"));
vi.mock("react-router", async (original) => ({
  ...(await original<typeof import("react-router")>()),
  useParams: () => ({ workspaceSlug: "ws" }),
}));
vi.mock("@/hooks/use-issue-layout-store", () => ({ useIssueStoreType: () => EIssuesStoreType.DEFAULT }));
vi.mock("@/hooks/use-issues-actions", () => ({
  useIssuesActions: () => ({
    createIssueAsGiven: (project: string, body: IssueCreate) =>
      (m.tab as Tab).app.issue.projectIssues.createIssue("ws", project, body),
  }),
}));
vi.mock("@/components/issues/issue-modal/use-issue-modal", () => ({
  useIssueModal: () => ({ allowedProjectIds: m.projects }),
}));
vi.mock("@/components/issues/create-issue-toast-action-items", () => ({ CreateIssueToastActionItems: () => null }));
vi.mock("./components/parent-tag", () => ({ IssueParentTag: () => null }));
vi.mock("@/components/dropdowns/project/dropdown", () => ({
  ProjectDropdown: ({ value, onChange }: { value?: string | null; onChange: (value: string | null) => void }) => (
    <select aria-label="project" value={value ?? ""} onChange={(event) => onChange(event.target.value || null)}>
      <option value="">No project</option>
      {m.projects.map((project) => (
        <option key={project} value={project}>
          {project}
        </option>
      ))}
    </select>
  ),
}));
vi.mock("@nerve/ui", async (original) => ({
  ...(await original<typeof import("@nerve/ui")>()),
  ...(await import("@/components/issues/issue-modal/fake-dialog")).modal,
}));

let tab: Tab;
let projectB: Project;
beforeEach(async () => {
  vi.useFakeTimers();
  const unlaidOut = document.createElement("div");
  // oxlint-disable-next-line no-extend-native -- declares what the test environment lacks; tests only
  Object.defineProperties(Range.prototype, {
    getClientRects: { configurable: true, value: () => unlaidOut.getClientRects() },
    getBoundingClientRect: { configurable: true, value: () => unlaidOut.getBoundingClientRect() },
  });
  tab = await draftFilesTab();
  m.tab = tab;
  projectB = projectOf("B", tab.workspace.id, { id: "B", member_role: 20 });
  // the workspace's second project, listed before the tab answers the rest of what the modal reads
  const respond = tab.nerve.respond;
  tab.nerve.respond = undefined;
  await loadProjects(tab.nerve, tab.app.projectRoot.project, tab.workspace, [tab.project, projectB]);
  tab.nerve.respond = respond;
  tab.nerve.calls.length = 0;
  m.projects = [tab.project.id, projectB.id];
  answeringPlanningLists();
});
afterEach(async () => {
  await tab.dispose();
});

/** Project A's cycles Now (under way) and Old (ended), its modules Core and Edge, and its archived module Gone. */
const planning = () => ({
  now: cycleOf(tab.project, "Now", { status: "current" }),
  old: cycleOf(tab.project, "Old", { status: "completed" }),
  core: moduleOf(tab.project, "Core"),
  edge: moduleOf(tab.project, "Edge"),
  gone: moduleOf(tab.project, "Gone", { status: "completed", archived_at: "2026-12-01T09:00:00Z" }),
});
/** A payload's fields that are project A's, which nerve checks against the draft's project as it publishes it. */
const ofProjectA = () => {
  const { now, core, gone } = planning();
  return {
    state_id: stateOf(tab.project, "Doing", "started", 2).id,
    parent_id: "issue-of-A",
    assignee_ids: ["u-Ann"],
    label_ids: [labelOf(tab.project, "Bug", 1).id],
    cycle_id: now.id,
    module_ids: [core.id, gone.id],
  };
};
/** Those fields in a payload that holds nothing of a project: its sets empty, which replace what it held, no other. */
const OF_NO_PROJECT = { assignee_ids: [], label_ids: [], module_ids: [] };
/** From now on nerve lists each project's cycles and modules as planning has A's; B has none. */
function answeringPlanningLists() {
  const { now, old, core, edge, gone } = planning();
  const lists: Record<string, Record<"cycles" | "modules", { listed: unknown[]; archived: unknown[] }>> = {
    A: {
      cycles: { listed: [rowOf(now), rowOf(old)], archived: [] },
      modules: { listed: [moduleRowOf(core), moduleRowOf(edge)], archived: [moduleRowOf(gone)] },
    },
    B: { cycles: { listed: [], archived: [] }, modules: { listed: [], archived: [] } },
  };
  const respond = tab.nerve.respond;
  tab.nerve.respond = (call) => {
    const match = /^\/api\/v0\/projects\/([^/]+)\/(cycles|modules)$/.exec(call.path);
    const of = match && lists[match[1]!]?.[match[2] as "cycles" | "modules"];
    if (call.method === "GET" && of)
      call.answer(json(200, { data: call.query.archived === "true" ? of.archived : of.listed }));
    else respond?.(call);
  };
}
/** A stored draft of project A (or of project) whose payload holds what fields say beside its name and description. */
const stored = (fields: IssueDraftPayload, project: string | null = tab.project.id) =>
  tab.seed({
    project_id: project,
    payload: { name: "Draft", description_html: "<p>Draft body</p>", ...fields },
  });
/**
 * The modal as the drafts open it, with an SWR cache of its own: this file's forms read the same lists in the same
 * session, and the cache's dedupe would keep a later test's new stores from them.
 */
const shown = (props: IssuesModalProps) =>
  act(async () =>
    tab.renderer.render(
      <StoreContext.Provider value={tab.app}>
        <SWRConfig value={{ provider: () => new Map() }}>
          <CreateUpdateIssueModalBase {...props} />
        </SWRConfig>
      </StoreContext.Provider>
    )
  );
/** Opens the stored draft's form as its row does, publishing it from there when publish says so. */
async function opened(draft: Draft, publish = false) {
  const held = tab.app.issue.workspaceDraftIssues.getIssueById(draft.id, "ws");
  await shown({ kind: "draft-edit", isOpen: true, draft: held!, offersPublish: publish, onClose: tab.close });
  // a draft of no project shows no cycle's field
  await tab.waitFor(() => !!editor() && (!draft.project_id || cycleField() !== undefined), "the draft's form");
  await act(async () => vi.advanceTimersByTimeAsync(50));
}
/** The form's labels' button: how many labels it holds, or its placeholder while it holds none. */
const labelsShown = () => form()?.querySelector('button[aria-label^="common.labels"]')?.textContent;
const saves = (draft: Draft) => tab.calls("PATCH", `/api/v0/drafts/${draft.id}`);
/** Saves the open form, and what it sent to save the draft. */
async function saved(draft: Draft) {
  await tab.submit();
  await tab.waitFor(() => saves(draft).length === 1, "the draft's save");
  const { base_updated_at, ...body } = saves(draft)[0]!.body as DraftUpdate;
  expect(base_updated_at).toBeDefined();
  return body;
}
const held = (draft: Draft) => tab.drafts().find((row) => row.id === draft.id);
/** Picks the option of name in the list a pick left open (the modules' list stays open), as a pointer does. */
async function also(name: string) {
  const option = [...document.querySelectorAll<HTMLElement>('[role="option"]')].find(
    (item) => item.textContent === name
  );
  expect(option, name).toBeDefined();
  await act(async () => {
    option!.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, cancelable: true, button: 0 }));
    await vi.advanceTimersByTimeAsync(20);
  });
}

it("shows the cycle and the modules the draft holds, an ended cycle and an archived module too, by their names", async () => {
  const { old, core, gone } = planning();
  await opened(await stored({ cycle_id: old.id, module_ids: [core.id, gone.id] }));
  await tab.waitFor(() => cycleField()?.textContent === "common.cycle: Old", "the ended cycle's name");
  expect(moduleField()?.textContent).toBe("common.modules: module.count 2: Core; Gone, common.archived");
});

it("leaves no cycle in the draft for No cycle: its save drops the key, its modules as they were", async () => {
  const { now, core, gone } = planning();
  const draft = await stored({ cycle_id: now.id, module_ids: [core.id, gone.id] });
  await opened(draft);
  await pickFrom(cycleField, "cycle.no_cycle");
  const body = await saved(draft);
  expect(body.payload).not.toHaveProperty("cycle_id");
  expect(body.payload?.module_ids).toEqual([core.id, gone.id]);
  await tab.waitFor(() => held(draft)?.payload.module_ids !== undefined && toasts.length === 1, "the saved draft");
  expect(held(draft)?.payload).not.toHaveProperty("cycle_id");
});

it("takes all its modules out of the draft as an empty set, which nerve keeps; left out, the set it held would stay", async () => {
  const { core, gone } = planning();
  const draft = await stored({ module_ids: [core.id, gone.id] });
  await opened(draft);
  await pickFrom(moduleField, "Core");
  await also("Gone, common.archived");
  expect(moduleField()?.textContent).toBe("common.modules: module.no_module");
  const body = await saved(draft);
  expect(body.payload?.module_ids).toEqual([]);
  await tab.waitFor(() => toasts.length === 1, "the saved draft");
  expect(held(draft)?.payload.module_ids).toEqual([]);
});

it.each([
  { from: "a draft's form", draft: true },
  { from: "a new work item's form, saved to the drafts", draft: false },
])("saves a new draft from $from with no cycle as no key, its modules as an empty set", async ({ draft }) => {
  const mode: IssueModalMode = draft
    ? { kind: "draft-create" }
    : { kind: "create", data: { project_id: tab.project.id }, storeType: EIssuesStoreType.PROJECT };
  await shown({ ...mode, isOpen: true, onClose: tab.close });
  await tab.waitFor(() => !!editor(), "the new form");
  if (draft) await tab.chooseProject(tab.project.id);
  await tab.waitFor(() => cycleField() !== undefined, "its project's fields");
  await tab.waitFor(() => cycleField()?.querySelector('[role="status"]') == null, "the form's lists");
  await pickFrom(cycleField, "Now");
  await pickFrom(cycleField, "cycle.no_cycle");
  await type(form()!.querySelector<HTMLInputElement>("#name"), "New");
  if (draft) await tab.submit();
  else await click("save_to_drafts");
  const creates = () => tab.calls("POST", "/api/v0/workspaces/ws/drafts");
  await tab.waitFor(() => creates().length === 1, "the new draft");
  const body = creates()[0]!.body as DraftCreate;
  expect(body.payload).toMatchObject({ name: "New", module_ids: [] });
  expect(body.payload).not.toHaveProperty("cycle_id");
});

it("leaves all the draft holds of its project as the form moves it to another, and keeps the rest", async () => {
  const rest: IssueDraftPayload = { priority: "high", start_date: "2026-12-01", target_date: "2026-12-31" };
  const draft = await stored({ ...ofProjectA(), ...rest });
  await opened(draft);
  expect(labelsShown()).toBe("common.label_count 1");
  await tab.chooseProject(projectB.id);
  await tab.waitFor(() => cycleField()?.textContent === "common.cycle: cycle.label 1", "B's form");
  expect(moduleField()?.textContent).toBe("common.modules: module.no_module");
  expect(labelsShown()).toBe("labels");
  expect(await saved(draft)).toEqual({
    project_id: projectB.id,
    payload: { name: "Draft", description_html: expect.stringContaining("Draft body"), ...rest, ...OF_NO_PROJECT },
  });
});

// Left in the draft, A's label would have nerve refuse it every time, and B's list of labels has no way to take it out.
it("publishes a draft of A's label in the project the form moved it to", async () => {
  const draft = await stored(ofProjectA());
  await opened(draft, true);
  await tab.chooseProject(projectB.id);
  const publish = tab.control.publish;
  tab.control.publish = (call, row) =>
    row.payload.label_ids?.length ? call.answer(fieldRefused("label_ids[0]")) : publish(call, row);
  await click("add_to_project");
  await tab.waitFor(() => tab.calls("POST", `/api/v0/drafts/${draft.id}/publish`).length === 1, "the publish");
  await act(async () => vi.advanceTimersByTimeAsync(50));
  expect(saves(draft).map((call) => (call.body as DraftUpdate).payload?.label_ids)).toEqual([[]]);
  expect(tab.issues.map((issue) => issue.project_id)).toEqual([projectB.id]);
  expect(tab.close).toHaveBeenCalledOnce();
});

// re-73 M2: back at the project it opened with, what the draft holds of it is its own again, which its save leaves.
it("keeps all the draft holds once the form moves it to another project and back", async () => {
  const own = ofProjectA();
  const draft = await stored(own);
  await opened(draft);
  await tab.chooseProject(projectB.id);
  await tab.waitFor(() => cycleField()?.textContent === "common.cycle: cycle.label 1", "B's form");
  await tab.chooseProject(tab.project.id);
  await tab.waitFor(() => cycleField()?.textContent === "common.cycle: Now", "A's form again");
  expect(moduleField()?.textContent).toBe("common.modules: module.count 2: Core; Gone, common.archived");
  expect(labelsShown()).toBe("common.label_count 1");
  await type(form()!.querySelector<HTMLInputElement>("#name"), "Renamed");
  const body = await saved(draft);
  expect(body.project_id ?? tab.project.id).toBe(tab.project.id);
  expect(body.payload).toMatchObject({ name: "Renamed", ...own });
  await tab.waitFor(() => toasts.length === 1, "the saved draft");
  expect(held(draft)?.payload).toMatchObject(own);
});

it("moved to another project, leaves what a write gave the draft of its project since its form opened", async () => {
  const written = ofProjectA();
  const draft = await stored({});
  await opened(draft);
  // its row's picks, confirmed while the form is open
  await act(async () =>
    tab.app.issue.workspaceDraftIssues.updateIssue("ws", draft.id, (row) => draftInput(written, row.payload))
  );
  expect(held(draft)?.payload).toMatchObject(written);
  tab.nerve.calls.length = 0;
  await tab.chooseProject(projectB.id);
  expect(await saved(draft)).toEqual({
    project_id: projectB.id,
    payload: { name: "Draft", description_html: expect.stringContaining("Draft body"), ...OF_NO_PROJECT },
  });
});

/** From now on nerve lists the workspace's members, of whom A has Ann, Cat and, its guest, Gus, and B Ann and Bob. */
function answeringMembers() {
  const lists: Record<string, unknown[]> = {
    "/api/v0/workspaces/ws/members": ["Ann", "Bob", "Cat", "Gus"].map((name) => membershipOf(name, {}, "ws")),
    "/api/v0/projects/A/members": [
      projectMemberOf(tab.project, "Ann"),
      projectMemberOf(tab.project, "Cat"),
      projectMemberOf(tab.project, "Gus", 5),
    ],
    "/api/v0/projects/B/members": [projectMemberOf(projectB, "Ann"), projectMemberOf(projectB, "Bob")],
    "/api/v0/projects/A/labels": [labelOf(tab.project, "Bug", 1)],
    "/api/v0/projects/B/labels": [labelOf(projectB, "Idea", 1)],
  };
  const respond = tab.nerve.respond;
  tab.nerve.respond = (call) => {
    const list = call.method === "GET" && !tab.control.hold(call) ? lists[call.path] : undefined;
    if (list) call.answer(json(200, { data: list }));
    else respond?.(call);
  };
}
/** What a draft of no project holds: everyone of the workspace, and a label of each project. */
const ofAny = () => ({
  assignee_ids: ["u-Ann", "u-Bob", "u-Cat", "u-Gus"],
  label_ids: [labelOf(tab.project, "Bug", 1).id, labelOf(projectB, "Idea", 1).id],
});
/** Of those, project A's, whose guest is not to be assigned. */
const ofAnyInA = () => ({ assignee_ids: ["u-Ann", "u-Cat"], label_ids: [labelOf(tab.project, "Bug", 1).id] });
const assigneeField = () =>
  [...(form()?.querySelectorAll("button") ?? [])].find((node) => node.textContent?.startsWith("assignees"));
const labelField = () => form()?.querySelector<HTMLButtonElement>('button[aria-label^="common.labels"]') ?? undefined;
/** The form's assignees, by their initials, and its labels, by their number; the fields' placeholders for none. */
const peopleAndLabels = () => [assigneeField()?.textContent?.replace("assignees", ""), labelsShown()];

// With no project the form offers the workspace's members and every label the tab holds, its first project's or not.
it("keeps those of the first project picked, of the assignees and labels picked before it", async () => {
  answeringMembers();
  await act(async () => {
    await Promise.all([tab.project, projectB].map(({ id }) => tab.app.label.fetchProjectLabels(id)));
  });
  await shown({ kind: "draft-create", isOpen: true, onClose: tab.close });
  await tab.waitFor(() => !!editor(), "the new draft's form");
  // a member's option is the initial of his picture, then his name
  await pickFrom(assigneeField, "AAnn");
  await also("BBob");
  await also("CCat");
  await also("GGus");
  await pickFrom(labelField, "Bug");
  await also("Idea");
  expect(peopleAndLabels()).toEqual(["AB+2", "common.label_count 2"]);
  await tab.chooseProject(tab.project.id);
  await tab.waitFor(() => peopleAndLabels().join() === "AC,common.label_count 1", "A's own");
  await type(form()!.querySelector<HTMLInputElement>("#name"), "New");
  await tab.submit();
  const creates = () => tab.calls("POST", "/api/v0/workspaces/ws/drafts");
  await tab.waitFor(() => creates().length === 1, "the new draft");
  expect(creates()[0]!.body).toMatchObject({ project_id: tab.project.id, payload: { name: "New", ...ofAnyInA() } });
});

/** Whether the form's save and its publish may be pressed. */
const sends = () => ["update", "add_to_project"].map((name) => !button(name).disabled);

// The two lists answer one after the other: neither alone is what the form waits for.
it.each([
  {
    lists: "answers with them",
    first: "members",
    answer: undefined,
    kept: ofAnyInA,
    shows: ["AC", "common.label_count 1"],
  },
  {
    lists: "refuses them",
    first: "labels",
    answer: () => problem(403, "auth.forbidden"),
    kept: ofAny,
    shows: ["AB+2", "common.label_count 2"],
  },
])(
  "keeps all a draft of no project holds of assignees and labels, and sends none, until nerve lists its first project's: nerve $lists",
  async ({ first, answer, kept, shows }) => {
    answeringMembers();
    await act(async () => tab.app.memberRoot.workspace.fetchWorkspaceMembers(tab.workspace));
    const draft = await stored(ofAny(), null);
    await opened(draft, true);
    expect(sends()).toEqual([true, true]);
    const normal = tab.nerve.respond;
    tab.control.hold = (call) => /projects\/A\/(members|labels)$/.test(call.path);
    await tab.chooseProject(tab.project.id);
    await tab.waitFor(() => tab.held.length === 2, "the reads of A's members and labels");
    await act(async () => vi.advanceTimersByTimeAsync(50));
    expect(peopleAndLabels()).toEqual(["AB+2", "common.label_count 2"]);
    expect(sends()).toEqual([false, false]);
    tab.control.hold = () => false;
    const answered = (call: Call | undefined) =>
      act(async () => {
        if (answer) call!.answer(answer());
        else normal?.(call!);
        await vi.advanceTimersByTimeAsync(50);
      });
    await answered(tab.held.find((call) => call.path.endsWith(first)));
    expect(sends()).toEqual([false, false]);
    await answered(tab.held.find((call) => !call.path.endsWith(first)));
    expect(sends()).toEqual([true, true]);
    expect(peopleAndLabels()).toEqual(shows);
    expect(await saved(draft)).toMatchObject({ project_id: tab.project.id, payload: kept() });
  }
);

it.each([
  { next: "to another project holds none", project: "B", kept: () => ({ assignee_ids: [], label_ids: [] }) },
  { next: "back to none holds all it held", project: null, kept: ofAny },
])("of assignees and labels, a draft of no project moved to a first project, then $next", async ({ project, kept }) => {
  answeringMembers();
  await act(async () => tab.app.memberRoot.project.fetchProjectMembers(projectB.id));
  const draft = await stored(ofAny(), null);
  await opened(draft);
  await tab.chooseProject(tab.project.id);
  await tab.waitFor(() => labelsShown() === "common.label_count 1", "A's own");
  await tab.chooseProject(project);
  await act(async () => vi.advanceTimersByTimeAsync(50));
  const { project_id = draft.project_id, payload: sent } = await saved(draft);
  expect([project_id, sent]).toMatchObject([project, kept()]);
});

/** Types name in the form's title. */
const typeName = (name: string) => type(form()!.querySelector<HTMLInputElement>("#name"), name);

// nerve stores the save that comes before a publish it refuses, and the form stays open: from then on the draft is not
// what the form was opened with, though the form may show that again.
it.each([
  { opens: "in a project", project: "A", own: ofProjectA, away: "B", again: "add_to_project" },
  { opens: "in no project", project: null, own: ofAny, away: "A", again: "update" },
])(
  "opened $opens and stored in another by a refused publish, a draft back there goes with all the form shows ($again)",
  async ({ project, own, away, again }) => {
    answeringMembers();
    await act(async () => tab.app.memberRoot.workspace.fetchWorkspaceMembers(tab.workspace));
    const draft = await stored(own(), project);
    await opened(draft, true);
    const first = peopleAndLabels();
    await tab.chooseProject(away);
    await act(async () => vi.advanceTimersByTimeAsync(50));
    const publish = tab.control.publish;
    await refusedPublish(draft, () => problem(409, "planning.archived"));
    expect(held(draft)?.project_id).toBe(away);
    expect(held(draft)?.payload).not.toMatchObject(own());
    await tab.chooseProject(project);
    await act(async () => vi.advanceTimersByTimeAsync(50));
    expect(peopleAndLabels()).toEqual(first);
    tab.control.publish = publish;
    await click(again);
    await tab.waitFor(() => saves(draft).length === 2, "the save back there");
    expect(saves(draft)[1]!.body).toMatchObject({ project_id: project, payload: own() });
  }
);

it("typed back after a refused publish stored another, the draft's name goes as the form shows it", async () => {
  const draft = await stored({});
  await opened(draft, true);
  await typeName("Renamed");
  await refusedPublish(draft, () => problem(409, "planning.archived"));
  expect(held(draft)?.payload.name).toBe("Renamed");
  await typeName("Draft");
  await click("update");
  await tab.waitFor(() => saves(draft).length === 2, "the save of the name typed back");
  expect((saves(draft)[1]!.body as DraftUpdate).payload?.name).toBe("Draft");
});

it.each([
  { answer: "keep_mine", sends: { project_id: "A", payload: { name: "Draft", assignee_ids: ["u-Ann", "u-Cat"] } } },
  { answer: "use_latest", sends: { payload: { name: "Draft", assignee_ids: ["u-of-B"], label_ids: [] } } },
])(
  "assignees picked in a project the draft was moved out of elsewhere are asked about, with the project: $answer",
  async ({ answer, sends: expected }) => {
    answeringMembers();
    await act(async () => tab.app.memberRoot.workspace.fetchWorkspaceMembers(tab.workspace));
    const draft = await stored(ofProjectA());
    await opened(draft);
    await pickFrom(assigneeField, "CCat");
    const elsewhere = { project_id: "B", payload: { ...OF_NO_PROJECT, name: "Draft", assignee_ids: ["u-of-B"] } };
    tab.control.update({ body: elsewhere, answer: () => {} } as unknown as Call, held(draft)!);
    await tab.submit();
    await tab.waitFor(() => !!form()?.textContent?.includes("content_files.draft.conflict"), "the question");
    expect(held(draft)).toMatchObject(elsewhere);
    await click(`content_files.draft.${answer}`);
    await act(async () => vi.advanceTimersByTimeAsync(50));
    await tab.submit();
    await tab.waitFor(() => tab.close.mock.calls.length > 0, "the save");
    const { base_updated_at: _, ...body } = saves(draft).at(-1)!.body as DraftUpdate;
    expect(body).toMatchObject(expected);
    expect(Object.hasOwn(body, "project_id")).toBe(Object.hasOwn(expected, "project_id"));
  }
);

// Every save sends the draft's whole payload: of a field the form never sent, as this page knows the draft by then.
it("saved again after a refused publish, a draft keeps what was written since of the fields the form never sent", async () => {
  const draft = await stored({
    priority: "high",
    start_date: "2026-12-01",
    label_ids: [labelOf(tab.project, "Bug", 1).id],
  });
  await opened(draft, true);
  await typeName("Renamed");
  await refusedPublish(draft, () => problem(409, "planning.archived"));
  const written: IssueDraftPayload = { priority: "low", start_date: "2026-12-05", label_ids: [] };
  // its row's picks, confirmed while the form is open
  await act(async () =>
    tab.app.issue.workspaceDraftIssues.updateIssue("ws", draft.id, (row) => draftInput(written, row.payload))
  );
  await click("update");
  await tab.waitFor(() => saves(draft).length === 3, "the form's next save");
  expect((saves(draft)[2]!.body as DraftUpdate).payload).toMatchObject({ name: "Renamed", ...written });
});

it("keeps those of the next project picked, of the assignees picked once the form's project is cleared", async () => {
  answeringMembers();
  const draft = await stored(ofProjectA());
  await opened(draft);
  await tab.chooseProject(null);
  expect(peopleAndLabels()).toEqual(["", "labels"]);
  await pickFrom(assigneeField, "AAnn");
  await also("CCat");
  await tab.chooseProject(projectB.id);
  await tab.waitFor(() => peopleAndLabels()[0] === "A", "B's own");
  expect((await saved(draft)).payload).toEqual({
    name: "Draft",
    description_html: expect.stringContaining("Draft body"),
    ...OF_NO_PROJECT,
    assignee_ids: ["u-Ann"],
  });
});

/**
 * Opens, on project A (or on project), a new draft or work item that starts as a copy of fields, turns Create more on,
 * moves the form to B and saves it there; gives what the form has sent so far, and sends it again. Closed with edits,
 * the form asks about them, as it does wherever it is opened.
 */
async function copiedToB(
  kind: "draft" | "work item",
  fields: IssueDraftPayload,
  project: string | null = tab.project.id
) {
  const copied = { name: "Copy", description_html: "<p>Copied</p>", ...fields };
  const sent = () => tab.calls("POST", kind === "draft" ? "/api/v0/workspaces/ws/drafts" : "/api/v0/projects/B/issues");
  const send = async () => {
    const before = sent().length;
    await tab.submit();
    await tab.waitFor(() => sent().length > before && toasts.length > before, `${kind} ${before + 1}`);
    await act(async () => vi.advanceTimersByTimeAsync(50));
  };
  const mode: IssueModalMode =
    kind === "draft"
      ? { kind: "draft-copy", seed: copied, projectId: project }
      : {
          kind: "create",
          data: { ...draftPayloadFields(copied), project_id: project },
          storeType: EIssuesStoreType.PROJECT,
        };
  await shown({ ...mode, isOpen: true, onClose: tab.close });
  await tab.waitFor(() => !!editor() && (!project || cycleField()?.textContent === "common.cycle: Now"), "the form");
  await act(async () => document.querySelector<HTMLElement>('[role="switch"][aria-label="create_more"]')!.click());
  await tab.chooseProject(projectB.id);
  await send();
  return { sent, send };
}

it.each([
  { kind: "draft", nothing: OF_NO_PROJECT },
  { kind: "work item", nothing: { assignee_ids: [], label_ids: [] } },
] as const)(
  "with Create more on, starts the next $kind in the project the form moved to with nothing of the one it opened in",
  async ({ kind, nothing }) => {
    const { sent, send } = await copiedToB(kind, ofProjectA());
    expect(labelsShown()).toBe("labels");
    expect(cycleField()?.textContent).toBe("common.cycle: cycle.label 1");
    await send();
    const fields = { name: "Copy", description_html: expect.any(String), ...nothing };
    const body = kind === "draft" ? { project_id: projectB.id, payload: fields } : fields;
    expect(sent().map((call) => call.body)).toEqual([body, body]);
  }
);

it("with Create more on, gives the next copy of a draft all that it copied once the form is back in its project", async () => {
  const own = ofProjectA();
  const { sent, send } = await copiedToB("draft", own);
  await tab.chooseProject(tab.project.id);
  expect(labelsShown()).toBe("common.label_count 1");
  await send();
  expect(sent()[1]!.body).toMatchObject({ project_id: tab.project.id, payload: own });
});

it("with Create more on, gives each copy of a draft of no project what its first project has of what it copied", async () => {
  answeringMembers();
  await act(async () => tab.app.memberRoot.workspace.fetchWorkspaceMembers(tab.workspace));
  const { sent, send } = await copiedToB("draft", ofAny(), null);
  expect(peopleAndLabels()).toEqual(["AB", "common.label_count 1"]);
  await send();
  const payload = { assignee_ids: ["u-Ann", "u-Bob"], label_ids: [labelOf(projectB, "Idea", 1).id] };
  for (const call of sent()) expect(call.body).toMatchObject({ project_id: projectB.id, payload });
  expect(sent()).toHaveLength(2);
});

it("with Create more on, closes the next copy at once while nobody touched it, though its project dropped some of it", async () => {
  answeringMembers();
  await act(async () => tab.app.memberRoot.workspace.fetchWorkspaceMembers(tab.workspace));
  await copiedToB("draft", ofAny(), null);
  expect(peopleAndLabels()).toEqual(["AB", "common.label_count 1"]);
  await click("discard");
  expect(document.body.textContent).not.toContain("issue.draft.save_prompt.title");
  expect(tab.close).toHaveBeenCalledOnce();
});

/** Publishes the open form's draft; nerve saves it, then refuses to publish it as answer says. */
async function refusedPublish(draft: Draft, answer: () => Response) {
  tab.control.publish = (call: Call) => call.answer(answer());
  await click("add_to_project");
  await tab.waitFor(() => tab.calls("POST", `/api/v0/drafts/${draft.id}/publish`).length === 1, "the publish");
  await act(async () => vi.advanceTimersByTimeAsync(50));
}

it.each([
  {
    refusal: "of its cycle",
    answer: () => fieldRefused("cycle_id"),
    field: cycleField,
    message: "errors.field.not_allowed",
  },
  {
    refusal: "that its cycle has ended",
    answer: () => problem(409, "planning.cycle_completed"),
    field: cycleField,
    message: "errors.planning_cycle_completed",
  },
  {
    refusal: "of a module",
    answer: () => fieldRefused("module_ids[0]"),
    field: moduleField,
    message: "errors.field.not_allowed",
  },
])(
  "shows nerve's refusal to publish the draft $refusal under its field, which takes the focus; the draft stays",
  async ({ answer, field, message }) => {
    const { old, core } = planning();
    const draft = await stored({ cycle_id: old.id, module_ids: [core.id] });
    await opened(draft, true);
    await refusedPublish(draft, answer);
    expect(refusedAs(field())).toEqual({ invalid: "true", message });
    expect(document.activeElement, "the focus").toBe(field());
    expect(toasts).toEqual([]);
    expect(form()).not.toBeNull();
    expect(tab.app.issue.workspaceDraftIssues.getIssueById(draft.id, "ws")).toBeDefined();
    expect(tab.issues).toEqual([]);
  }
);

/** What each field's control is called; a new field of the form has its refusal shown too, and is said here. */
const CALLED: Record<Exclude<IssueFormField, "project_id">, string> = {
  name: "title",
  description_html: "description",
  state_id: "state",
  priority: "common.priority",
  assignee_ids: "assignees",
  label_ids: "common.labels",
  start_date: "start_date",
  target_date: "due_date",
  parent_id: "common.parent",
  cycle_id: "common.cycle",
  module_ids: "common.modules",
};
// None of the lists by which its people and labels are named has been read: what is wrong is said all the same.
it.each(Object.entries(CALLED))(
  "says under it that nerve refuses the draft's %s to publish it, and gives it the focus",
  async (field, called) => {
    const draft = await stored(ofProjectA());
    await opened(draft, true);
    await refusedPublish(draft, () => fieldRefused(field.endsWith("_ids") ? `${field}[0]` : field));
    const control = document.activeElement as HTMLElement;
    expect(refusedAs(control as HTMLButtonElement)).toEqual({ invalid: "true", message: "errors.field.not_allowed" });
    expect(control.getAttribute("aria-label") ?? control.textContent).toContain(called);
    expect(toasts).toEqual([]);
  }
);

it.each(["planning.archived", "planning.cycles_disabled"])(
  "says why nerve refused to publish the draft when it names no field (%s); the draft stays",
  async (code) => {
    const { now, core } = planning();
    const draft = await stored({ cycle_id: now.id, module_ids: [core.id] });
    await opened(draft, true);
    await refusedPublish(draft, () => problem(409, code));
    expect(toasts).toEqual([expect.objectContaining({ type: "error", message: `errors.${code.replace(".", "_")}` })]);
    expect([refusedAs(cycleField()).invalid, refusedAs(moduleField()).invalid]).toEqual([null, null]);
    expect(form()).not.toBeNull();
    expect(tab.app.issue.workspaceDraftIssues.getIssueById(draft.id, "ws")).toBeDefined();
  }
);

// T12's note: a copy with images goes as a draft, which nerve publishes; its cycle is the form's, though the project's
// cycles were turned off as the dialog was open, and nerve refuses to publish it (design 3.3): the copy's draft stays.
it("keeps a copy's draft whose cycle nerve refuses to publish, the project's cycles turned off as its dialog was open", async () => {
  const { now, core } = planning();
  const s1 = "44444444-4444-4444-8444-000000000001";
  tab.assets.set(s1, contentAssetOf(s1, tab.hosts.issue, "description"));
  await shown({
    kind: "copy",
    readsDescription: false,
    isOpen: true,
    data: {
      name: "Copy",
      project_id: tab.project.id,
      description_html: `<p>First</p><image-component src="${s1}"></image-component>`,
      cycle_id: now.id,
      module_ids: [core.id],
    },
    sourceIssueId: tab.issue.id,
    storeType: EIssuesStoreType.PROJECT,
    onClose: tab.close,
  });
  await tab.waitFor(() => !!editor() && cycleField()?.textContent === "common.cycle: Now", "the copy's form");
  act(() => tab.app.projectRoot.project.confirmProject(tab.project, (project) => ({ ...project, cycle_view: false })));
  await tab.waitFor(() => cycleField() === undefined, "the cycle's field gone");
  const publish = tab.control.publish;
  tab.control.publish = (call, draft) =>
    draft.payload.cycle_id ? call.answer(problem(409, "planning.cycles_disabled")) : publish(call, draft);
  await tab.submit();
  await tab.waitFor(() => tab.calls("POST", /\/drafts\/[^/]+\/publish$/).length === 1, "the publish");
  await act(async () => vi.advanceTimersByTimeAsync(100));
  expect(toasts.map(({ message }) => message)).toEqual(["errors.planning_cycles_disabled"]);
  expect(tab.drafts()).toEqual([expect.objectContaining({ payload: expect.objectContaining({ cycle_id: now.id }) })]);
  expect(document.body.textContent).toContain("content_files.copy.kept");
  expect(tab.issues).toEqual([]);
  expect(form()).not.toBeNull();
});
