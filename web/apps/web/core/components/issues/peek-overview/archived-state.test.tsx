// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { act } from "react";
import { MemoryRouter } from "react-router";
import { SWRConfig } from "swr";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { State } from "@nerve/api-client";
import { answered, json } from "@/lib/auth/fake-nerve";
import { issueSelectionTab } from "@/components/core/modals/fake-issue-selection";
import { issueDetailOf } from "@/store/issue/fake-issues";
import { loadProject, stateOf } from "@/store/project/fake-projects";
import type { RootStore } from "@/store/root.store";
import { IssuePeekOverview } from "./root";
import { openIssuePeek } from "./selection";

// The peek on a work item of an archived project (M8 P5 spec §2.9, R6; M7-M8-26.1, -26.2), as the notifications page
// opens it: the session's stores real over a fake nerve, which answers each request as it comes; the workspace's state
// catalog (the workspace shell's) read before, which lists no archived project's. The peek's own read of the work item
// reads its project's states, and again when the store gives none yet as it reads the sub-items (every read
// answered); the state's name the button shows is the one that read gives, the property read-only: the project is
// archived. The other properties have their own tests; here they are absent.

const bound = vi.hoisted(() => ({ app: undefined as RootStore | undefined }));
vi.mock("@/hooks/store/store-context", async () => ({
  get rootStore() {
    return bound.app;
  },
  StoreContext: (await import("react")).createContext<RootStore | undefined>(undefined),
}));
vi.mock("@/lib/auth/api-client", () => ({ tokenManager: { state: { loginId: "one" } }, publicClient: {} }));
vi.mock("@/lib/auth/use-session", () => ({ useSession: () => ({ status: "signed-in", loginId: "one" }) }));
vi.mock("react-router", async (original) => ({
  ...(await original<typeof import("react-router")>()),
  useParams: () => ({ workspaceSlug: "ws" }),
  useNavigate: () => () => undefined,
}));
vi.mock("@nerve/i18n", () => import("@/lib/fake-i18n"));
vi.mock("@nerve/propel/toast", () => import("@/lib/fake-toast"));
vi.mock("../issue-detail/issue-activity", () => ({ IssueActivity: () => null }));
vi.mock("../issue-detail-widgets/issue-detail-widget-collapsibles", () => ({
  IssueDetailWidgetCollapsibles: () => null,
}));
vi.mock("./issue-detail", () => ({ PeekOverviewIssueDetails: () => null }));
vi.mock("@/components/dropdowns/member/dropdown", () => ({ MemberDropdown: () => null }));
vi.mock("@/components/dropdowns/priority", () => ({ PriorityDropdown: () => null }));
vi.mock("@/components/dropdowns/date", () => ({ DateDropdown: () => null }));
vi.mock("@/components/issues/parent-select-root", () => ({ IssueParentSelectRoot: () => null }));
vi.mock("../issue-detail/label", () => ({ IssueLabel: () => null }));
vi.mock("../issue-detail/planning-properties", () => ({ IssuePlanningProperties: () => null }));

let tab: Awaited<ReturnType<typeof issueSelectionTab>>;
/** The project's states as nerve lists them to the caller, its member, as he reads them. */
let listed: State[];
const STATES = "/api/v0/projects/A/states";

beforeEach(async () => {
  tab = await issueSelectionTab();
  bound.app = tab.app;
  const { nerve, app, workspace, project } = tab;
  nerve.respond = undefined;
  // the workspace shell's catalog, before the project was archived: none of the project's (it was not his then)
  const catalog = () => app.state.fetchWorkspaceStates(workspace);
  await answered(nerve, catalog, ["GET", "/api/v0/workspaces/ws/states"], { data: [] }, "the catalog");
  await loadProject(nerve, app.projectRoot.project, project, { ...project, archived_at: "2026-11-20T09:00:00Z" });
  nerve.calls.length = 0;
  nerve.respond = (call) => {
    if (call.method !== "GET") return;
    if (call.path === STATES) call.answer(json(200, { data: listed }));
    else if (call.path === "/api/v0/issues/x")
      call.answer(json(200, { ...issueDetailOf("x"), state_id: stateOf(project, "Backlog", "backlog", 1).id }));
    else call.answer(json(200, { data: [], next_cursor: null }));
  };
});
afterEach(async () => tab.close());

/** Opens the peek on the work item x of the archived project A, and lets its reads be answered. */
async function peek() {
  openIssuePeek(tab.app.issue.issueDetail, { workspaceSlug: "ws", projectId: "A", issueId: "x" });
  await tab.render(
    <MemoryRouter>
      <SWRConfig value={{ provider: () => new Map() }}>
        <IssuePeekOverview hostScope="notifications" />
      </SWRConfig>
    </MemoryRouter>
  );
  await act(async () => vi.advanceTimersByTimeAsync(100));
}
/** The state's button of the peek's properties: its name, and whether it is disabled. */
function stateButton() {
  const button = [...document.querySelectorAll("button")].find((each) => each.textContent?.startsWith("state: "));
  return [button?.textContent, button?.disabled];
}

it("names the work item's state as its project's states, read for the peek, give it; the property read-only", async () => {
  listed = [
    stateOf(tab.project, "Backlog", "backlog", 1, { default: true }),
    stateOf(tab.project, "Todo", "unstarted", 2),
  ];
  await peek();
  expect(stateButton()).toEqual(["state: Backlog", true]);
  expect(tab.nerve.to(STATES).length).toBeGreaterThan(0);
});

it("names none when nerve lists the project no states (the contract before M8 §15 D3): the read decides the name", async () => {
  listed = [];
  await peek();
  expect(stateButton()).toEqual(["state: state", true]);
});
