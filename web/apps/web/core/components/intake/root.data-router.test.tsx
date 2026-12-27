// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { act, use, type ComponentProps, type ComponentType } from "react";
import { createRoot, type Root } from "react-dom/client";
import {
  createBrowserRouter,
  RouterProvider,
  useLocation,
  useNavigate,
  useNavigation,
  useNavigationType,
  type DataStrategyFunction,
  type DataStrategyResult,
} from "react-router";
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
import type { IntakeLanding } from "./landing";
import { IntakePageStateProvider } from "./page-state";
import { IntakeIssueRoot } from "./root";

// The intake page's own replaces on a data router, as the app's (M8 P5 spec §2.11 item 7, R8): the first row's
// selection and the leave as an action ends never take the user's navigation's place while it is pending, nor stay
// undone once the router is back, after Back and Forward, on the address the page drew. Each cell runs on two routers,
// both on the browser's history (jsdom's): one with no loaders, whose navigations complete at once unless a route's
// module is to load; one like the app's (HydratedRouter's data strategy), whose every navigation is loading first and
// completes only after an await (appLike). The user's link goes to a route whose module is held (lazy), the router's
// navigation pending until the test gives it; the page Back goes to is drawn by an element held on a promise
// (use(held.drawing)), the drawing behind the router. nerve's answer to the list's read is held (a fake nerve); no
// held navigation is awaited (a data router's navigate settles only once it completes). The detail is a stand-in that
// keeps the leave the page gave it as it drew (an action's end calls the one of the render it began in, as
// use-intake-actions.ts's triaged does). (d) records, and does not assert, the navigation state the page draws and the
// router's notifications through Back and Forward (annotate; spec §2.11 item 7 (d)). @nerve/i18n's text is its key.

const held = vi.hoisted(() => ({
  where: undefined as { path: string; type: string } | undefined,
  navigate: undefined as unknown as (to: string) => unknown,
  leave: undefined as IntakeLanding["leave"] | undefined,
  /** While set, the page Back goes to cannot be drawn yet: its element waits on it. */
  drawing: undefined as Promise<void> | undefined,
  /** The cycles page's module, which the router loads (lazy) until the test gives it. */
  module: undefined as Promise<{ Component: ComponentType }> | undefined,
  /** The navigation state each drawing of the intake page read (useNavigation), for (d)'s record. */
  drawn: [] as string[],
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
  IntakeContentRoot: (props: ComponentProps<typeof IntakeContentRoot>) => {
    held.leave = props.selection.leave;
    return <p data-detail={props.intakeIssueId} />;
  },
}));
vi.mock("./sidebar/root", () => ({ IntakeSidebar: () => <ul data-sidebar /> }));

/** Where the router is, as it draws it, and how it came there; the user's way to move (a link's navigate). */
function Where() {
  const { pathname, search } = useLocation();
  held.where = { path: pathname + search, type: useNavigationType() };
  held.navigate = useNavigate();
  return null;
}
/** A page other than the intake's: drawn once held.drawing is in, if set. */
function Elsewhere() {
  if (held.drawing) use(held.drawing);
  return <Where />;
}
/** The navigation state as the intake page draws it. */
function Drawn() {
  held.drawn.push(useNavigation().state);
  return null;
}

const INTAKE = "/acme/projects/p-web/intake";
const OPEN = `${INTAKE}?currentTab=open`;
const WORK_ITEMS = "/acme/projects/p-web/issues";
const CYCLES = "/acme/projects/p-web/cycles";

/** Like the app's router (HydratedRouter's data strategy): loading first, its loads resolved after an await. */
const appLike: DataStrategyFunction = async ({ matches }) => {
  await Promise.resolve();
  const loading = matches.filter((match) => match.shouldLoad);
  const results = await Promise.all(loading.map((match) => match.resolve()));
  return Object.fromEntries(loading.map((match, i): [string, DataStrategyResult] => [match.route.id, results[i]!]));
};
const CONFIGS = [
  { name: "no loaders", dataStrategy: undefined },
  { name: "the app's (each navigation loading, then done after an await)", dataStrategy: appLike },
];

let tab: Awaited<ReturnType<typeof intakeTab>>;
let host: HTMLDivElement, root: Root, cache: Map<string, unknown>;
let router: ReturnType<typeof createBrowserRouter> | undefined;
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
beforeEach(async () => {
  vi.useFakeTimers();
  Object.assign(held, { where: undefined, leave: undefined, drawing: undefined, module: undefined, drawn: [] });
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

/** A promise the test resolves when it says. */
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => (resolve = done));
  return { promise, resolve };
}
/**
 * Opens the intake page at OPEN + more, its entry the history's last, after the project's work items (Back's), on a
 * router of the configuration given (dataStrategy). The page reached so is a POP, its entry's key "default".
 */
async function render(dataStrategy: DataStrategyFunction | undefined, more = "") {
  window.history.replaceState(null, "", WORK_ITEMS);
  window.history.pushState(null, "", OPEN + more);
  const made = createBrowserRouter(
    [
      { path: "/:workspaceSlug/projects/:projectId/issues", element: <Elsewhere /> },
      { path: "/:workspaceSlug/projects/:projectId/cycles", lazy: () => held.module! },
      {
        path: "/:workspaceSlug/projects/:projectId/intake",
        element: (
          <IntakePageStateProvider>
            <Where />
            <Drawn />
            <IntakeIssueRoot workspaceSlug="acme" projectId="p-web" />
          </IntakePageStateProvider>
        ),
      },
    ],
    { dataStrategy }
  );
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
  await act(async () => call.answer(json(200, page)));
  await settled();
}
/** The user's link to the cycles page, whose module the router loads until the test gives it: never awaited. */
async function linkPending() {
  const module = deferred<{ Component: ComponentType }>();
  held.module = module.promise;
  await act(async () => void held.navigate(CYCLES));
  await settled();
  expect([router!.state.navigation.state, router!.state.navigation.location?.pathname]).toEqual(["loading", CYCLES]);
  return async () => {
    await act(async () => module.resolve({ Component: Elsewhere }));
    await settled();
  };
}
/** The window's address, its path and its query. */
const address = () => window.location.pathname + window.location.search;
/** The router's address, where it now is (its navigation pending or not). */
const routerAt = () => router!.state.location.pathname + router!.state.location.search;
const one = intakeIssueOf("One", { sequence_id: 1 });
const two = intakeIssueOf("Two", { sequence_id: 2 });

describe.each(CONFIGS)("the intake page on a data router ($name)", ({ dataStrategy }) => {
  it("(a) leaves a link pending as the list's answer comes: no first row selected over it, the user lands where he went", async () => {
    await render(dataStrategy);
    const read = await listRead(0);
    const entries = window.history.length;
    const release = await linkPending();
    await answer(read, pageOf([one, two]));
    // while his link is pending the page moves nothing: the window, the history and the router where they were
    expect
      .soft([address(), window.history.length, routerAt(), router!.state.navigation.state])
      .toEqual([OPEN, entries, OPEN, "loading"]);
    await release();
    expect([address(), window.history.length, held.where]).toEqual([
      CYCLES,
      entries + 1,
      { path: CYCLES, type: "PUSH" },
    ]);
  });

  it("(b) leaves a link pending as an action's end leaves the selection: the link pressed after the render that gave the leave", async () => {
    await render(dataStrategy, "&inboxIssueId=i-One");
    await answer(await listRead(0), pageOf([one, two]));
    // the leave the page gave as it drew, before the user's press: the one an action begun then ends with
    const leave = held.leave!;
    const entries = window.history.length;
    const release = await linkPending();
    await act(async () => leave("i-One", "i-Two"));
    await settled();
    expect
      .soft([address(), window.history.length, routerAt(), router!.state.navigation.state])
      .toEqual([`${OPEN}&inboxIssueId=i-One`, entries, `${OPEN}&inboxIssueId=i-One`, "loading"]);
    await release();
    expect([address(), window.history.length, held.where]).toEqual([
      CYCLES,
      entries + 1,
      { path: CYCLES, type: "PUSH" },
    ]);
  });

  // F1 (the limited re-review): reached by a POP (its entry's key "default"), nothing selected, the list's read out;
  // Back to a page the router has but cannot draw yet; the list answers (the guard blocks: the router is elsewhere);
  // Forward before that page is drawn. The router is back on the address the page drew, by the same action, the same
  // entry: the location drawn is the same object; the page selects its first row then, by a replace.
  it("(d) selects the first row once the router is back on the page's address after Back and Forward, the guard having blocked", async ({
    annotate,
  }) => {
    await render(dataStrategy);
    const read = await listRead(0);
    const notified: string[] = [];
    router!.subscribe((state) => void notified.push(`${state.navigation.state} ${state.location.pathname}`));
    const before = held.drawn.length;
    held.drawing = new Promise<void>(() => {});
    await act(async () => {
      window.history.back();
      // jsdom goes Back in a task of its own
      await vi.advanceTimersByTimeAsync(50);
    });
    await settled();
    expect.soft([address(), routerAt(), held.where]).toEqual([WORK_ITEMS, WORK_ITEMS, { path: OPEN, type: "POP" }]);
    const back = { drawn: held.drawn.slice(before), notified: [...notified] };
    await answer(read, pageOf([one, two]));
    expect.soft([address(), held.where]).toEqual([WORK_ITEMS, { path: OPEN, type: "POP" }]);
    const answered = held.drawn.length;
    notified.length = 0;
    await act(async () => {
      window.history.forward();
      await vi.advanceTimersByTimeAsync(50);
    });
    await settled();
    await annotate(JSON.stringify({ back, forward: { drawn: held.drawn.slice(answered), notified: [...notified] } }));
    expect([address(), held.where]).toEqual([
      `${OPEN}&inboxIssueId=i-One`,
      { path: `${OPEN}&inboxIssueId=i-One`, type: "REPLACE" },
    ]);
  });

  // The controls: with no navigation, the page's own replaces are done (the effect and the leave ran).
  it("(e) selects the first row by a replace once the list is read, nothing pending", async () => {
    await render(dataStrategy);
    await answer(await listRead(0), pageOf([one, two]));
    expect([address(), held.where]).toEqual([
      `${OPEN}&inboxIssueId=i-One`,
      { path: `${OPEN}&inboxIssueId=i-One`, type: "REPLACE" },
    ]);
  });

  it("(e) leaves the selection by a replace as an action ends, nothing pending", async () => {
    await render(dataStrategy, "&inboxIssueId=i-One");
    await answer(await listRead(0), pageOf([one, two]));
    const entries = window.history.length;
    await act(async () => held.leave!("i-One", "i-Two"));
    await settled();
    expect([address(), window.history.length, held.where]).toEqual([
      `${OPEN}&inboxIssueId=i-Two`,
      entries,
      { path: `${OPEN}&inboxIssueId=i-Two`, type: "REPLACE" },
    ]);
  });
});
