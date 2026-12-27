/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
// The columns of a grouping by cycle and by module (P7b spec 2.4, R4): the project's cycles (modules) that are not
// archived in nerve's order, then the archived ones the answer has, named once the archive is read, then those the
// answer has that neither list does, "None" last; and the column of each that nerve refuses a work item's joining.
// Any other grouping by a directory gives the answer's groups the directory does not list a column too, after the
// directory's own: a person who left the project or is its guest, a label or a state made since the page read them.
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { Cycle, Module } from "@nerve/api-client";
import type { IGroupByColumn, TIssueGroupByOptions } from "@nerve/types";
import { loadLabels, loadStates } from "@/store/fake-project-lists";
import { loadWorkspaceMembers, membershipOf } from "@/store/member/workspace/fake-members";
import {
  cycleOf,
  labelOf,
  loadProjectMembers,
  loadProjects,
  moduleOf,
  projectMemberOf,
  projectOf,
  stateOf,
} from "@/store/project/fake-projects";
import { loadArchivedCycles, loadCycles, rowOf } from "@/store/planning/fake-cycles";
import { loadArchivedModules, loadModules, moduleRowOf } from "@/store/planning/fake-modules";
import { issueStoreTab } from "@/store/issue/fake-issues";
import { getGroupByColumns } from "./group-columns";

const bound = vi.hoisted(() => ({ app: undefined as unknown }));
vi.mock("@/hooks/store/store-context", () => ({
  get rootStore() {
    return bound.app;
  },
}));
vi.mock("@/lib/auth/api-client", () => ({ tokenManager: { state: { loginId: "A" } }, publicClient: {} }));

let tab: Awaited<ReturnType<typeof issueStoreTab>>;
beforeEach(async () => {
  vi.useFakeTimers();
  tab = await issueStoreTab();
  bound.app = tab.app;
});
afterEach(() => {
  tab.app.dispose();
  vi.useRealTimers();
});

const archivedAt = "2026-10-20T09:00:00Z";
/** The page's texts, each its key. */
const t = (key: string) => key;
const columns = (groupBy: TIssueGroupByOptions, groupIds: string[], isWorkspaceLevel = false) =>
  getGroupByColumns({ t, groupBy, includeNone: true, isWorkspaceLevel, groupIds, workspaceSlug: "ws", projectId: "A" });
const shown = (list: IGroupByColumn[] | undefined) =>
  list?.map(({ id, name, payload, archived, refusal }) => ({ id, name, payload, archived, refusal }));

function cycles() {
  const project = tab.project;
  return {
    sprint: cycleOf(project, "Sprint", { status: "current" }),
    next: cycleOf(project, "Next", { status: "upcoming" }),
    ended: cycleOf(project, "Ended", { status: "completed" }),
    old: cycleOf(project, "Old", { status: "completed", archived_at: archivedAt }),
    older: cycleOf(project, "Older", { status: "completed", archived_at: "2026-10-10T09:00:00Z" }),
  };
}
const cycleColumn = (cycle: Cycle, fields: Partial<IGroupByColumn> = {}) => ({
  id: cycle.id,
  name: cycle.name,
  payload: { cycle_id: cycle.id },
  archived: undefined,
  refusal: undefined,
  ...fields,
});
const unnamed = (id: string, payload: IGroupByColumn["payload"]) => ({
  id,
  name: "—",
  payload,
  archived: undefined,
  refusal: undefined,
});
const none = { id: "none", name: "common.none", payload: {}, archived: undefined, refusal: undefined };

it("orders a cycle's columns by the directory: the list, the answer's archived and unknown ones, None last", async () => {
  const { sprint, next, ended, old, older } = cycles();
  await loadCycles(
    tab.nerve,
    tab.app.planning.cycles,
    [sprint, next, ended].map((cycle) => rowOf(cycle)),
    tab.project
  );
  // nerve's groups by the text of their keys, "none" last: an id the web cannot name yet among them.
  const answer = [older.id, "X", old.id, sprint.id, "none"];
  expect(shown(columns("cycle", answer))).toEqual([
    cycleColumn(sprint),
    cycleColumn(next),
    cycleColumn(ended, { refusal: "planning.cycle_completed" }),
    unnamed(older.id, { cycle_id: older.id }),
    unnamed("X", { cycle_id: "X" }),
    unnamed(old.id, { cycle_id: old.id }),
    none,
  ]);
  // The archive, the latest archived first, names the archived ones and orders them; X, deleted meanwhile, after.
  await loadArchivedCycles(
    tab.nerve,
    tab.app.planning.cycles,
    [old, older].map((cycle) => rowOf(cycle)),
    tab.project
  );
  expect(shown(columns("cycle", answer))).toEqual([
    cycleColumn(sprint),
    cycleColumn(next),
    cycleColumn(ended, { refusal: "planning.cycle_completed" }),
    cycleColumn(old, { archived: true, refusal: "planning.archived" }),
    cycleColumn(older, { archived: true, refusal: "planning.archived" }),
    unnamed("X", { cycle_id: "X" }),
    none,
  ]);
  // An archived cycle the answer does not have has no column.
  expect(shown(columns("cycle", [sprint.id, "none"]))?.map(({ id }) => id)).toEqual([
    sprint.id,
    next.id,
    ended.id,
    "none",
  ]);
});

const moduleColumn = (item: Module, fields: Partial<IGroupByColumn> = {}) => ({
  id: item.id,
  name: item.name,
  payload: { module_ids: [item.id] },
  archived: undefined,
  refusal: undefined,
  ...fields,
});

it("orders a module's columns as a cycle's, whatever their status, an archived one refused", async () => {
  const project = tab.project;
  const alpha = moduleOf(project, "Alpha", { status: "completed" });
  const beta = moduleOf(project, "Beta", { status: "in-progress" });
  const gamma = moduleOf(project, "Gamma", { archived_at: archivedAt });
  await loadModules(
    tab.nerve,
    tab.app.planning.modules,
    [alpha, beta].map((item) => moduleRowOf(item)),
    project
  );
  const answer = [gamma.id, beta.id, "none"];
  expect(shown(columns("module", answer))).toEqual([
    moduleColumn(alpha),
    moduleColumn(beta),
    unnamed(gamma.id, { module_ids: [gamma.id] }),
    none,
  ]);
  await loadArchivedModules(tab.nerve, tab.app.planning.modules, [moduleRowOf(gamma)], project);
  expect(shown(columns("module", answer))).toEqual([
    moduleColumn(alpha),
    moduleColumn(beta),
    moduleColumn(gamma, { archived: true, refusal: "planning.archived" }),
    none,
  ]);
});

it("refuses every column with a value while the project has the domain turned off, None not", async () => {
  const { sprint, ended, old } = cycles();
  const alpha = moduleOf(tab.project, "Alpha");
  await loadCycles(
    tab.nerve,
    tab.app.planning.cycles,
    [sprint, ended].map((cycle) => rowOf(cycle)),
    tab.project
  );
  await loadArchivedCycles(tab.nerve, tab.app.planning.cycles, [rowOf(old)], tab.project);
  await loadModules(tab.nerve, tab.app.planning.modules, [moduleRowOf(alpha)], tab.project);
  await loadProjects(tab.nerve, tab.app.projectRoot.project, tab.workspace, [
    projectOf("A", tab.workspace.id, { id: "A", cycle_view: false, module_view: false }),
  ]);
  expect(shown(columns("cycle", [old.id, "none"]))).toEqual([
    cycleColumn(sprint, { refusal: "planning.cycles_disabled" }),
    cycleColumn(ended, { refusal: "planning.cycles_disabled" }),
    cycleColumn(old, { archived: true, refusal: "planning.cycles_disabled" }),
    none,
  ]);
  expect(shown(columns("module", ["none"]))).toEqual([
    moduleColumn(alpha, { refusal: "planning.modules_disabled" }),
    none,
  ]);
});

it("gives no cycle or module columns to a list of several projects", async () => {
  expect(columns("cycle", ["none"], true)).toBeUndefined();
  expect(columns("module", ["none"], true)).toBeUndefined();
});

const column = (
  id: string,
  name: string,
  payload: IGroupByColumn["payload"],
  fields: Partial<IGroupByColumn> = {}
) => ({
  ...unnamed(id, payload),
  name,
  ...fields,
});

/** Ann and Bea are the project's members and Gil its guest; Leo left it, a member of the workspace still. */
async function people() {
  const profiles = ["Ann", "Bea", "Gil", "Leo"].map((name) => membershipOf(name, {}, "ws"));
  await loadWorkspaceMembers(tab.nerve, tab.app.memberRoot, tab.workspace, profiles);
  const members = [
    projectMemberOf(tab.project, "Bea"),
    projectMemberOf(tab.project, "Gil", 5),
    projectMemberOf(tab.project, "Ann"),
  ];
  await loadProjectMembers(tab.nerve, tab.app.memberRoot, "A", members);
}
/** nerve's groups, by the text of their keys: a member, the guest, one no profile names, and the one who left. */
const answeredPeople = ["u-Ann", "u-Gil", "u-Gone", "u-Leo"];

it("gives everyone the answer assigns work items to a column: the members, then the others, None last", async () => {
  await people();
  const refusal = "unassignable" as const;
  expect(shown(columns("assignees", [...answeredPeople, "none"]))).toEqual([
    column("u-Ann", "Ann", { assignee_ids: ["u-Ann"] }),
    column("u-Bea", "Bea", { assignee_ids: ["u-Bea"] }),
    column("u-Gil", "Gil", {}, { refusal }),
    column("u-Gone", "—", {}, { refusal }),
    column("u-Leo", "Leo", {}, { refusal }),
    none,
  ]);
  // Who is no member and has no work item of the answer has no column.
  expect(shown(columns("assignees", ["none"]))?.map(({ id }) => id)).toEqual(["u-Ann", "u-Bea", "none"]);
});

it("gives everyone who created a work item of the answer a column, and those of no known creator None", async () => {
  await people();
  const creators = [
    column("u-Ann", "Ann", {}),
    column("u-Bea", "Bea", {}),
    column("u-Gil", "Gil", {}),
    column("u-Gone", "—", {}),
    column("u-Leo", "Leo", {}),
  ];
  expect(shown(columns("created_by", answeredPeople))).toEqual(creators);
  expect(shown(columns("created_by", [...answeredPeople, "none"]))).toEqual([...creators, none]);
});

it("refuses no one an assignment while the project's members are not read: nerve decides", async () => {
  await loadWorkspaceMembers(tab.nerve, tab.app.memberRoot, tab.workspace, [membershipOf("Ann", {}, "ws")]);
  expect(shown(columns("assignees", ["u-Ann", "none"]))).toEqual([
    column("u-Ann", "Ann", { assignee_ids: ["u-Ann"] }),
    none,
  ]);
});

it("gives a label and a state of the answer made since the page read the project's a column, unnamed", async () => {
  const bug = labelOf(tab.project, "Bug", 1);
  const todo = stateOf(tab.project, "Todo", "unstarted", 1);
  await loadLabels(tab.nerve, tab.app.label, [bug], tab.project);
  await loadStates(tab.nerve, tab.app.state, [todo], tab.project);
  expect(shown(columns("labels", ["new", bug.id, "none"]))).toEqual([
    column(bug.id, "Bug", { label_ids: [bug.id] }),
    column("new", "—", { label_ids: ["new"] }),
    none,
  ]);
  expect(shown(columns("state", ["new", todo.id]))).toEqual([
    column(todo.id, "Todo", { state_id: todo.id }),
    column("new", "—", { state_id: "new" }),
  ]);
});

// A grouping nerve keeps that the web has no columns for, target_date saved through the API, has none: the layouts
// draw no group rather than throw (M8 P5 spec §2.13, M6-14).
it("gives no columns to a grouping nerve keeps that the web has none for, target_date, where it gives a priority's", () => {
  const scope = {
    t,
    includeNone: true,
    isWorkspaceLevel: false,
    groupIds: ["none"],
    workspaceSlug: "ws",
    projectId: "A",
  };
  expect(getGroupByColumns({ ...scope, groupBy: "priority" })).toBeDefined();
  expect(getGroupByColumns({ ...scope, groupBy: "target_date" })).toBeUndefined();
});

it("names in the page's language what is no value of the project's: every work item, a group of states, a priority", () => {
  const scope = { t, isWorkspaceLevel: false, workspaceSlug: "ws", projectId: "A" };
  const names = (groupBy: TIssueGroupByOptions | undefined) =>
    getGroupByColumns({ ...scope, groupBy, includeNone: true })?.map(({ name }) => name);
  expect(names(undefined)).toEqual(["issue.all"]);
  expect(names("state_detail.group")).toEqual(
    ["backlog", "unstarted", "started", "completed", "cancelled"].map(
      (group) => `project_settings.states.groups.${group}`
    )
  );
  expect(names("priority")).toEqual(["urgent", "high", "medium", "low", "none"]);
});
