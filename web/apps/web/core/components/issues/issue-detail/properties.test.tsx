// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
// M6 P7a spec 2.3, 2.5, R3, R11, R12, R14: the cycle and the modules a work item is in, among its properties in its
// detail's sidebar and in its preview, against the session's stores and a fake nerve. What a panel decides is asked of
// both: which properties it lists, whether they can be changed, and that the two read a name once between them. What a
// pick sends is the one component's under them, asked of the sidebar: one PATCH a pick; the modules as one addition or
// removal each, worked out in the work item's turn from the set it then holds.
import { act } from "react";
import { SWRConfig } from "swr";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { Cycle, IssueDetail, Module, Project } from "@nerve/api-client";
import { all, click, draw, host, names, pick, settle, takeDown } from "@/lib/fake-dom";
import { json, problem } from "@/lib/auth/fake-nerve";
import { until } from "@/lib/auth/fake-time";
import { toasts } from "@/lib/fake-toast";
import { issueDetailOf } from "@/store/issue/fake-issues";
import { issueStoreTab } from "@/store/issue/fake-issue-tab";
import { cycleRequests, loadCycles, rowOf } from "@/store/planning/fake-cycles";
import { loadArchivedModules, loadModules, moduleRequests, moduleRowOf } from "@/store/planning/fake-modules";
import { cycleOf, loadProjects, moduleOf } from "@/store/project/fake-projects";
import { PeekOverviewProperties } from "../peek-overview/properties";
import { IssueDetailsSidebar } from "./sidebar";
import { useIssueOperations } from "./use-issue-operations";

vi.mock("react-router", () => ({ useParams: () => ({ workspaceSlug: "ws" }) }));
vi.mock("@/hooks/store/use-member", () => ({ useMember: () => ({ getUserDetails: () => undefined }) }));
// The panels' other properties have their own tests; here they are absent.
vi.mock("@/components/dropdowns/state/dropdown", () => ({ StateDropdown: () => null }));
vi.mock("@/components/dropdowns/member/dropdown", () => ({ MemberDropdown: () => null }));
vi.mock("@/components/dropdowns/priority", () => ({ PriorityDropdown: () => null }));
vi.mock("@/components/dropdowns/date", () => ({ DateDropdown: () => null }));
vi.mock("@/components/issues/parent-select-root", () => ({ IssueParentSelectRoot: () => null }));
vi.mock("./label", () => ({ IssueLabel: () => null }));

let tab: Awaited<ReturnType<typeof issueStoreTab>>;
let now: Cycle, next: Cycle, shelved: Cycle;
let alpha: Module, beta: Module, delta: Module, gamma: Module;
beforeEach(async () => {
  vi.useFakeTimers();
  tab = await issueStoreTab();
  const archived = { status: "completed", archived_at: "2026-10-20T00:00:00Z" } as const;
  now = cycleOf(tab.project, "Now", { status: "current" });
  next = cycleOf(tab.project, "Next", { status: "upcoming" });
  shelved = cycleOf(tab.project, "Shelved", archived);
  alpha = moduleOf(tab.project, "Alpha", { status: "in-progress" });
  beta = moduleOf(tab.project, "Beta");
  delta = moduleOf(tab.project, "Delta", { status: "completed" });
  gamma = moduleOf(tab.project, "Gamma", archived);
});
afterEach(async () => {
  await takeDown();
  tab.app.dispose();
});

type Planned = "cycle" | "modules";
/** What nerve lists of the project: its cycles and its modules, those not archived, in its order. */
const listed = () => ({
  cycle: [now, next].map((item) => rowOf(item)),
  modules: [delta, alpha, beta].map((item) => moduleRowOf(item)),
});
const pathOf = (what: Planned) => (what === "cycle" ? cycleRequests : moduleRequests).list(tab.project);
let edits = 0;
/** The work item as nerve gives it next. */
const workItem = (fields: Partial<IssueDetail>): IssueDetail => ({
  ...issueDetailOf("x"),
  updated_at: new Date(Date.UTC(2026, 9, 29, 0, ++edits)).toISOString(),
  ...fields,
});
const accept = (fields: Partial<IssueDetail>) =>
  tab.app.issue.issues.acceptRead(workItem(fields), tab.app.issue.captureRead());
/** The work item in Now and in the modules, the project's cycles and modules read, the archived Gamma among them. */
async function given(...modules: Module[]) {
  const { planning } = tab.app;
  await loadCycles(tab.nerve, planning.cycles, listed().cycle, tab.project);
  await loadModules(tab.nerve, planning.modules, listed().modules, tab.project);
  await loadArchivedModules(tab.nerve, planning.modules, [moduleRowOf(gamma)], tab.project);
  accept({ cycle_id: now.id, module_ids: modules.map(({ id }) => id) });
  tab.nerve.calls.length = 0;
}

const PANELS = ["sidebar", "preview"] as const;
type Shown = { panels?: readonly (typeof PANELS)[number][]; editable?: boolean };
function Panels({ panels = ["sidebar"], editable = true }: Shown) {
  const issue = { workspaceSlug: "ws", projectId: "A", issueId: "x" };
  const issueOperations = useIssueOperations("ws", "A", "x");
  return panels.map((panel) =>
    panel === "sidebar" ? (
      <IssueDetailsSidebar key={panel} {...issue} issueOperations={issueOperations} isEditable={editable} />
    ) : (
      <PeekOverviewProperties key={panel} {...issue} issueOperations={issueOperations} disabled={!editable} />
    )
  );
}
const show = (shown: Shown = {}) =>
  draw(
    <SWRConfig value={{ provider: () => new Map() }}>
      <Panels {...shown} />
    </SWRConfig>,
    tab.app
  );
/** What a panel says beside its buttons: its title, then the name of each of its properties. */
function said() {
  const texts = document.createTreeWalker(host, NodeFilter.SHOW_TEXT);
  const found: Node[] = [];
  while (texts.nextNode()) found.push(texts.currentNode);
  return found.filter((text) => !text.parentElement?.closest("button")).map((text) => text.textContent);
}
/** The buttons that say the cycle, or the modules, one a panel that shows them. */
const controls = (what: Planned) =>
  all("button", host).filter(({ textContent }) => textContent?.startsWith(`common.${what}: `));
const shownAs = (what: Planned) => controls(what).map(({ textContent }) => textContent);
const patches = () => tab.nerve.calls.filter((call) => call.method === "PATCH");
/** nerve answers the n-th PATCH: with the work item as it then is, or with a refusal. */
async function answer(n: number, what: Partial<IssueDetail> | Response) {
  await act(async () => patches()[n]!.answer(what instanceof Response ? what : json(200, workItem(what))));
  await settle(20);
}
/** Opens the list of the cycles or of the modules, and answers its read of the project's. */
async function open(what: Planned) {
  const at = tab.nerve.calls.length;
  await click(controls(what)[0]);
  await act(async () => until(() => tab.nerve.calls.length === at + 1, "the list's read"));
  const read = tab.nerve.calls[at]!;
  expect([read.method, read.path, read.query]).toEqual(["GET", pathOf(what), {}]);
  await act(async () => read.answer(json(200, { data: listed()[what] })));
  await settle(20);
}
/** Picks one of the open list, and lets what that sends be sent. */
async function choose(name: string) {
  await pick(name);
  await settle(20);
}

it.each(PANELS)(
  "the %s lists the modules and the cycle after the due date, each while its project has it on",
  async (panel) => {
    await given(alpha);
    await show({ panels: [panel] });
    const PROPERTIES = [
      "common.properties",
      "common.state",
      "common.assignees",
      "common.priority",
      "common.order_by.start_date",
      "common.order_by.due_date",
      "common.modules",
      "common.cycle",
      "common.parent",
      "common.labels",
    ];
    expect(said()).toEqual(PROPERTIES);
    expect([...shownAs("modules"), ...shownAs("cycle")]).toEqual(["common.modules: Alpha", "common.cycle: Now"]);
    const having = (fields: Partial<Project>) =>
      act(async () => {
        await loadProjects(tab.nerve, tab.app.projectRoot.project, tab.workspace, [{ ...tab.project, ...fields }]);
      });
    await having({ cycle_view: false });
    expect(said()).toEqual(PROPERTIES.filter((name) => name !== "common.cycle"));
    expect([...shownAs("modules"), ...shownAs("cycle")]).toEqual(["common.modules: Alpha"]);
    await having({ module_view: false });
    expect(said()).toEqual(PROPERTIES.filter((name) => name !== "common.modules"));
    expect([...shownAs("modules"), ...shownAs("cycle")]).toEqual(["common.cycle: Now"]);
  }
);

it.each(PANELS)("the %s of a work item that cannot be edited opens no list of them", async (panel) => {
  await given(alpha, gamma);
  await show({ panels: [panel], editable: false });
  for (const what of ["cycle", "modules"] as const) {
    expect(controls(what).map(({ disabled }) => disabled)).toEqual([true]);
    // oxlint-disable-next-line no-await-in-loop -- One is pressed after the other.
    await click(controls(what)[0]);
  }
  await settle(50);
  expect(document.querySelector('[role="listbox"]')).toBeNull();
  expect(tab.nerve.calls).toEqual([]);
});

it.each([
  ["cycle", "Shelved"],
  ["modules", "Gamma"],
] as const)(
  "an archived one is named, with its caption, once the project's lists are read, once for both panels: the %s",
  async (what, name) => {
    accept(what === "cycle" ? { cycle_id: shelved.id } : { module_ids: [gamma.id] });
    const reads = () => tab.nerve.calls.filter((call) => call.method === "GET" && call.path === pathOf(what));
    const asked = () => reads().map(({ query }) => query);
    await show({ panels: PANELS });
    expect(shownAs(what), "no name yet").toEqual([`common.${what}: `, `common.${what}: `]);
    await settle(50);
    expect(asked(), "its list first, once").toEqual([{}]);
    await act(async () => reads()[0]!.answer(json(200, { data: listed()[what] })));
    await settle(50);
    expect(asked(), "then its archive, once").toEqual([{}, { archived: "true" }]);
    await act(async () =>
      reads()[1]!.answer(json(200, { data: what === "cycle" ? [rowOf(shelved)] : [moduleRowOf(gamma)] }))
    );
    await settle(50);
    const named = `common.${what}: ${name}, common.archived`;
    expect(shownAs(what)).toEqual([named, named]);
    expect(reads()).toHaveLength(2);
  }
);

it("sends a pick as one PATCH of the cycle alone, and shows the cycle once nerve has it", async () => {
  await given();
  await show();
  await open("cycle");
  await choose("Next");
  expect(patches().map((call) => [call.path, call.body])).toEqual([["/api/v0/issues/x", { cycle_id: next.id }]]);
  expect(shownAs("cycle"), "nerve's value until it answers").toEqual(["common.cycle: Now"]);
  await answer(0, { cycle_id: next.id });
  expect(shownAs("cycle")).toEqual(["common.cycle: Next"]);
  expect(patches()).toHaveLength(1);
  expect(toasts).toEqual([]);
});

it("sends two picks in a row as two PATCHes, each of the cycle picked", async () => {
  await given();
  await show();
  await open("cycle");
  await choose("Next");
  await open("cycle");
  await choose("cycle.no_cycle");
  expect(patches(), "the second waits for the first").toHaveLength(1);
  await answer(0, { cycle_id: next.id });
  expect(patches().map((call) => call.body)).toEqual([{ cycle_id: next.id }, { cycle_id: null }]);
  await answer(1, { cycle_id: null });
  expect(shownAs("cycle")).toEqual(["common.cycle: cycle.no_cycle"]);
});

it("sends two picks while the first PATCH is out as two changes of the modules, each in its turn", async () => {
  await given(alpha, gamma);
  await show();
  await open("modules");
  await choose("Beta");
  await choose("Alpha");
  expect(patches(), "the second waits for the first").toHaveLength(1);
  expect(patches()[0]!.body).toEqual({ add_module_ids: [beta.id] });
  expect(shownAs("modules"), "nerve's modules until it answers").toEqual([
    "common.modules: module.count: Alpha; Gamma, common.archived",
  ]);
  await answer(0, { module_ids: [alpha.id, gamma.id, beta.id] });
  expect(patches()[1]!.body).toEqual({ remove_module_ids: [alpha.id] });
  await answer(1, { module_ids: [gamma.id, beta.id] });
  expect(shownAs("modules")).toEqual(["common.modules: module.count: Gamma, common.archived; Beta"]);
  expect(patches()).toHaveLength(2);
  expect(toasts).toEqual([]);
});

it("takes the work item out of an archived module through the list, which then no longer lists it", async () => {
  await given(alpha, gamma);
  await show();
  await open("modules");
  expect(names("option")).toEqual(["Delta", "Alpha", "Beta", "Gamma, common.archived"]);
  await choose("Gamma, common.archived");
  expect(patches().map((call) => [call.path, call.body])).toEqual([
    ["/api/v0/issues/x", { remove_module_ids: [gamma.id] }],
  ]);
  await answer(0, { module_ids: [alpha.id] });
  expect(shownAs("modules")).toEqual(["common.modules: Alpha"]);
  expect(names("option")).toEqual(["Delta", "Alpha", "Beta"]);
});

it.each([
  ["cycle", "Next", "cycle_completed", "Now"],
  ["modules", "Beta", "archived", "module.count: Alpha; Gamma, common.archived"],
] as const)("says why nerve refused a pick and keeps showing nerve's %s", async (what, picked, refusal, kept) => {
  await given(alpha, gamma);
  await show();
  await open(what);
  await choose(picked);
  await answer(0, problem(409, `planning.${refusal}`));
  expect(toasts.map((toast) => toast.message)).toEqual([`errors.planning_${refusal}`]);
  expect(shownAs(what)).toEqual([`common.${what}: ${kept}`]);
  expect(patches()).toHaveLength(1);
});
