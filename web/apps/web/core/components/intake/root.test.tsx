// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { act, use, type ComponentProps } from "react";
import { createRoot, type Root } from "react-dom/client";
import { createBrowserRouter, Link, RouterProvider, useLocation, useNavigate, useNavigationType } from "react-router";
import { SWRConfig } from "swr";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { IntakeIssuePage } from "@nerve/api-client";
import type { EmptyStateCompact } from "@nerve/propel/empty-state";
import type { Call } from "@/lib/auth/fake-nerve";
import { json } from "@/lib/auth/fake-nerve";
import { until } from "@/lib/auth/fake-time";
import { acme, intakeIssueOf, intakeTab, listPath, pageOf } from "@/store/issue/intake/fake-intake";
import { loadProjects, projectOf } from "@/store/project/fake-projects";
import type { IntakeContentRoot } from "./content";
import { IntakePageStateProvider } from "./page-state";
import { IntakeIssueRoot } from "./root";
import type { IntakeSidebar } from "./sidebar/root";

// The intake page's body (P5a spec 2.6, 2.7, R5, R14): the sidebar beside the selected work item's detail. The
// selection is the address's (?inboxIssueId): a row's press is the user's (a push), so that Back returns to the work
// item selected before; with none selected and the list read with rows, the first is selected by a replace, the page's
// own doing. The whole layout waits for the page's first read; a later read, of another tab or other filters, waits
// in the list alone, the tabs kept. On a narrow screen with nothing selected, a named button shows or hides the list.
// The sidebar and the detail are stand-ins here (the sidebar's rows links to their addresses); the list's read, the
// stores, SWR and HTTP are real, with the test's cache. The router is a data router on the browser's history
// (createBrowserRouter, on jsdom's), as the app's is, so that the address is the window's, as in a browser, which what
// the page has drawn may lag; each test sets the window's address first, the router made after it and disposed of
// after the test (M8 P5 spec §2.11); jsdom goes Back in a task of its own, which the fake timers run. @nerve/i18n's
// text is its key.

const held = vi.hoisted(() => ({
  where: undefined as { search: string; type: string } | undefined,
  navigate: undefined as unknown as (to: string | number) => void,
  /** While set, the project's cycles page is still loading (its module, its data): the router cannot draw it yet. */
  loading: undefined as Promise<void> | undefined,
}));
vi.mock("@/lib/auth/api-client", () => ({ tokenManager: { state: { loginId: "one" } }, publicClient: {} }));
vi.mock("@/hooks/store/store-context", () => ({ rootStore: {} }));
vi.mock("@/lib/auth/use-session", () => ({ useSession: () => ({ status: "signed-in", loginId: "one" }) }));
vi.mock("@nerve/i18n", () => import("@/lib/fake-i18n"));
vi.mock("@nerve/propel/empty-state", () => ({
  EmptyStateCompact: (props: ComponentProps<typeof EmptyStateCompact>) => <p data-empty-state>{props.title}</p>,
}));
vi.mock("@/hooks/store/use-intake", () => ({ useIntake: () => tab.store }));
vi.mock("@/hooks/store/use-project", () => ({ useProject: () => tab.app.projectRoot.project }));
vi.mock("@/hooks/store/use-workspace", () => ({ useWorkspace: () => tab.app.workspaceRoot }));
vi.mock("@/hooks/store/user", () => ({ useUserPermissions: () => tab.app.user.permission }));
vi.mock("@/hooks/store/use-issue-detail", () => ({ useIssueDetail: () => tab.app.issue.issueDetail }));
vi.mock("./content", () => ({
  IntakeContentRoot: (props: ComponentProps<typeof IntakeContentRoot>) => <p data-detail={props.intakeIssueId} />,
}));
vi.mock("./sidebar/root", () => ({
  IntakeSidebar: (props: ComponentProps<typeof IntakeSidebar>) => (
    <ul data-sidebar>
      {props.list.page?.data.map((row) => (
        <li key={row.id}>
          <Link to={`/acme/projects/p-web/intake?currentTab=open&inboxIssueId=${row.id}`}>{row.name}</Link>
        </li>
      ))}
    </ul>
  ),
}));

function Where() {
  const location = useLocation();
  held.where = { search: location.search, type: useNavigationType() };
  held.navigate = useNavigate() as never;
  return null;
}
/** A page the router draws once it has loaded (held.loading), as a data router waits for a route's module and data. */
function Loading() {
  if (held.loading) use(held.loading);
  return <Where />;
}

let tab: Awaited<ReturnType<typeof intakeTab>>;
let host: HTMLDivElement, root: Root, cache: Map<string, unknown>;
let router: ReturnType<typeof createBrowserRouter> | undefined;
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
beforeEach(async () => {
  vi.useFakeTimers();
  held.loading = undefined;
  tab = await intakeTab();
  await loadProjects(tab.nerve, tab.app.projectRoot.project, acme, [
    projectOf("WEB", acme.id, { intake_view: true, member_role: 20 }),
  ]);
  tab.nerve.calls.length = 0;
  cache = new Map();
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  router?.dispose();
  router = undefined;
  tab.app.dispose();
  vi.useRealTimers();
});

async function render(search = "?currentTab=open") {
  window.history.replaceState(null, "", `/acme/projects/p-web/intake${search}`);
  const made = createBrowserRouter([
    { path: "/:workspaceSlug/projects/:projectId/issues", element: <Where /> },
    { path: "/:workspaceSlug/projects/:projectId/cycles", element: <Loading /> },
    {
      path: "/:workspaceSlug/projects/:projectId/intake",
      element: (
        <IntakePageStateProvider>
          <Where />
          <IntakeIssueRoot workspaceSlug="acme" projectId="p-web" />
        </IntakePageStateProvider>
      ),
    },
  ]);
  router = made;
  await act(async () =>
    root.render(
      <SWRConfig value={{ provider: () => cache as never }}>
        <RouterProvider router={made} />
      </SWRConfig>
    )
  );
}
const settled = () => act(async () => void (await vi.advanceTimersByTimeAsync(50)));
async function listRead(before: number): Promise<Call> {
  await act(async () => until(() => tab.nerve.to(listPath("p-web")).length > before, `list read ${before + 1}`));
  return tab.nerve.to(listPath("p-web"))[before]!;
}
async function answer(call: Call, page: IntakeIssuePage) {
  call.answer(json(200, page));
  await settled();
}
const one = intakeIssueOf("One", { sequence_id: 1 });
const two = intakeIssueOf("Two", { sequence_id: 2 });
const sidebar = () => host.querySelector("[data-sidebar]");
const detail = () => host.querySelector<HTMLElement>("[data-detail]")?.dataset.detail;
const link = (name: string) => [...host.querySelectorAll("a")].find((found) => found.textContent === name)!;
const toggle = () => host.querySelector<HTMLButtonElement>('button[aria-label="intake_issue.a11y.list_toggle"]');

describe("IntakeIssueRoot", () => {
  it("waits for the page's first read with the whole layout's placeholder; a later read waits in the list alone", async () => {
    await render();
    const first = await listRead(0);
    expect(sidebar()).toBeNull();
    expect(host.querySelector('[role="status"]')?.textContent).toContain("common.loading");
    await answer(first, pageOf([one]));
    expect(sidebar()).not.toBeNull();
    await act(async () => held.navigate("/acme/projects/p-web/intake?currentTab=closed"));
    await listRead(1);
    expect(sidebar()).not.toBeNull();
  });

  it("selects the list's first row by a replace once it is read with rows and nothing is selected", async () => {
    await render();
    await answer(await listRead(0), pageOf([one, two]));
    expect(held.where).toEqual({ search: "?currentTab=open&inboxIssueId=i-One", type: "REPLACE" });
    expect(detail()).toBe("i-One");
  });

  it("keeps the selection the address names, selecting nothing else", async () => {
    await render("?currentTab=open&inboxIssueId=i-Two");
    await answer(await listRead(0), pageOf([one, two]));
    expect(held.where).toEqual({ search: "?currentTab=open&inboxIssueId=i-Two", type: "POP" });
    expect(detail()).toBe("i-Two");
  });

  it("holds the selection in the address: a row's press is a push, and Back returns to the work item selected before", async () => {
    await render();
    await answer(await listRead(0), pageOf([one, two]));
    await act(async () => link("Two").click());
    expect(held.where).toEqual({ search: "?currentTab=open&inboxIssueId=i-Two", type: "PUSH" });
    expect(detail()).toBe("i-Two");
    // not awaited: a data router's Back settles once its popstate is followed, in jsdom's task the fake timers run
    await act(async () => void held.navigate(-1));
    // jsdom goes Back in a task of its own
    await settled();
    expect(held.where?.search).toBe("?currentTab=open&inboxIssueId=i-One");
    expect(detail()).toBe("i-One");
  });

  it("selects nothing in a list of no rows, saying to select a work item", async () => {
    await render();
    await answer(await listRead(0), pageOf([]));
    expect(held.where).toEqual({ search: "?currentTab=open", type: "POP" });
    expect(detail()).toBeUndefined();
    expect(host.querySelector("[data-empty-state]")?.textContent).toBe("project_empty_state.intake_main.title");
  });

  it("offers, on a narrow screen with nothing selected, a named button that shows and hides the list", async () => {
    await render();
    await answer(await listRead(0), pageOf([]));
    expect(toggle()?.getAttribute("aria-expanded")).toBe("true");
    await act(async () => toggle()!.click());
    expect(toggle()?.getAttribute("aria-expanded")).toBe("false");
    await act(async () => toggle()!.click());
    expect(toggle()?.getAttribute("aria-expanded")).toBe("true");
  });
});

// H20's kin (M8 P4 spec §2.2, R9): a browser's router draws the user's change of the address (Back, a link) in a
// transition, after the window has it, and the list's answer can come before; the page selects its first row only
// while the window's whole address is the one it drew, never by a replace over the entry the user went to. One act
// holds React's drawing until it ends, the address the user went to the window's alone meanwhile; the control changes
// nothing, and the page selects its first row by a replace (the effect ran). A test that goes Back sets the tab's
// history first, as fake-intake-page.tsx's opened() does: whatever an earlier test left, the entry Back goes to is
// before's.
const INTAKE = "/acme/projects/p-web/intake";
const WORK_ITEMS = "/acme/projects/p-web/issues";
const CYCLES = "/acme/projects/p-web/cycles";
/** The window's address, its path and its query. */
const address = () => window.location.pathname + window.location.search;
/** Sets the tab's history: before, which Back goes to, then start, the page's. */
function after(before: string, start: string) {
  window.history.replaceState(null, "", before);
  window.history.pushState(null, "", start);
}
describe("IntakeIssueRoot, its first row's selection as the user changes the address", () => {
  it.each([
    {
      by: "Back",
      before: WORK_ITEMS,
      change: () => held.navigate(-1),
      window: WORK_ITEMS,
      landed: WORK_ITEMS,
      where: { search: "", type: "POP" },
    },
    {
      by: "a link",
      before: undefined,
      change: () => held.navigate(WORK_ITEMS),
      window: WORK_ITEMS,
      landed: WORK_ITEMS,
      where: { search: "", type: "PUSH" },
    },
    {
      by: "nothing (the control)",
      before: undefined,
      change: () => {},
      window: `${INTAKE}?currentTab=open`,
      landed: `${INTAKE}?currentTab=open&inboxIssueId=i-One`,
      where: { search: "?currentTab=open&inboxIssueId=i-One", type: "REPLACE" },
    },
  ])(
    "leaves the address as the user changed it by $by, the list's answer coming before the page draws it",
    async ({ before, change, window: went, landed, where }) => {
      if (before) after(before, `${INTAKE}?currentTab=open`);
      await render();
      const read = await listRead(0);
      await act(async () => {
        change();
        // jsdom goes Back in a task of its own
        await vi.advanceTimersByTimeAsync(50);
        // the window has the address the user went to; the page still draws the one before, nothing selected
        expect([address(), held.where]).toEqual([went, { search: "?currentTab=open", type: "POP" }]);
        read.answer(json(200, pageOf([one, two])));
        await vi.advanceTimersByTimeAsync(50);
      });
      await settled();
      // the user's address, in the window and drawn, no selection written over it; the control's, the page's replace
      expect([address(), held.where]).toEqual([landed, where]);
    }
  );

  // Back, then Forward before the page Back went to is drawn (its module or data loading, as a data router's pending
  // POP): the list's answer comes between, the guard blocks it, and the router then draws the intake's address again,
  // its strings the same, by another action (a POP, the address reached by a push). The page looks again then, as the
  // drawn location is another object (the router's is new only when one of its fields is).
  it("selects the first row once the router draws the address again after Back and Forward, the guard having blocked", async () => {
    await render();
    await act(async () => held.navigate(CYCLES));
    await act(async () => held.navigate(`${INTAKE}?currentTab=open`));
    await settled();
    const read = tab.nerve.to(listPath("p-web")).at(-1)!;
    held.loading = new Promise<void>(() => {});
    await act(async () => {
      held.navigate(-1);
      // jsdom goes Back in a task of its own
      await vi.advanceTimersByTimeAsync(50);
    });
    // the window has the cycles page, which the router cannot draw yet; the page still draws the intake
    expect([address(), held.where]).toEqual([CYCLES, { search: "?currentTab=open", type: "PUSH" }]);
    await answer(read, pageOf([one, two]));
    // the guard blocked the page's replace: the window is not the address it drew
    expect([address(), held.where, detail()]).toEqual([
      CYCLES,
      { search: "?currentTab=open", type: "PUSH" },
      undefined,
    ]);
    await act(async () => {
      held.navigate(1);
      await vi.advanceTimersByTimeAsync(50);
    });
    await settled();
    expect([address(), held.where]).toEqual([
      `${INTAKE}?currentTab=open&inboxIssueId=i-One`,
      { search: "?currentTab=open&inboxIssueId=i-One", type: "REPLACE" },
    ]);
  });

  it("selects the first row of the intake address Back went to once it draws it, the one before left as it was", async () => {
    after(`${INTAKE}?currentTab=open`, `${INTAKE}?currentTab=closed`);
    await render("?currentTab=closed");
    const closed = await listRead(0);
    await act(async () => {
      held.navigate(-1);
      // jsdom goes Back in a task of its own
      await vi.advanceTimersByTimeAsync(50);
      // the window has the open tab Back went to; the page still draws the closed one, nothing selected
      expect([address(), held.where]).toEqual([
        `${INTAKE}?currentTab=open`,
        { search: "?currentTab=closed", type: "POP" },
      ]);
      closed.answer(json(200, pageOf([two])));
      await vi.advanceTimersByTimeAsync(50);
    });
    await settled();
    // the page draws the open tab, nothing selected, and reads its list, whose first row it selects then
    expect([address(), held.where]).toEqual([`${INTAKE}?currentTab=open`, { search: "?currentTab=open", type: "POP" }]);
    await answer(await listRead(1), pageOf([one, two]));
    expect([address(), held.where]).toEqual([
      `${INTAKE}?currentTab=open&inboxIssueId=i-One`,
      { search: "?currentTab=open&inboxIssueId=i-One", type: "REPLACE" },
    ]);
  });
});
