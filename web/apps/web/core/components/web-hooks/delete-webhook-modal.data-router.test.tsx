// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { act, type ComponentType } from "react";
import { createRoot } from "react-dom/client";
import {
  createBrowserRouter,
  createMemoryRouter,
  RouterProvider,
  useLocation,
  useNavigate,
  useNavigationType,
  useParams,
  type DataStrategyFunction,
  type DataStrategyResult,
  type RouteObject,
} from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ApiClient, Webhook } from "@nerve/api-client";
import Page from "@/app/(all)/[workspaceSlug]/(settings)/settings/(workspace)/webhooks/[webhookId]/page";
import { FakeNerve, json, noContent, type Call } from "@/lib/auth/fake-nerve";
import { signedIn } from "@/lib/auth/fake-tab";
import { until } from "@/lib/auth/fake-time";
import type { SessionState } from "@/lib/auth/token-manager";
import { toasts } from "@/lib/fake-toast";
import { membershipOf } from "@/store/member/workspace/fake-members";
import { WebhooksStore } from "@/store/workspace/webhooks.store";
import { workspaceOf } from "@/store/workspace/fake-workspaces";

// A webhook's deletion as its page follows it, on a data router as the app's (M8 P5 spec §2.11 item 7, R8): nerve's
// late answer never takes the place of the user's navigation while it is pending (c), and is followed, said and the
// list put in the page's place, while nothing is (e); its source is the router, not the window (f). (c) and (e) run on
// two routers on the browser's history (jsdom's): one with no loaders; one like the app's (HydratedRouter's data
// strategy), its every navigation loading first and done after an await (appLike). The user's link goes to a route
// whose module is held (lazy), never awaited (a data router's navigate settles once it completes). (f) runs on a
// router in memory alone, at the webhook's page while the window is elsewhere: on the browser's router the two
// addresses are the same whenever nothing is pending. The real store and SWR, against a fake nerve; @nerve/i18n's text
// is its key.

const held = vi.hoisted(() => ({
  session: { status: "signed-out" } as SessionState,
  store: undefined as unknown,
  where: undefined as { path: string; type: string } | undefined,
  navigate: undefined as unknown as (to: string) => unknown,
  /** The members page's module, which the router loads (lazy) until the test gives it. */
  module: undefined as Promise<{ Component: ComponentType }> | undefined,
}));
vi.mock("@nerve/i18n", () => import("@/lib/fake-i18n"));
vi.mock("@nerve/propel/toast", () => import("@/lib/fake-toast"));
vi.mock("@/lib/auth/api-client", () => import("@/lib/auth/fake-tab"));
vi.mock("@/lib/auth/use-session", () => ({ useSession: () => held.session }));
vi.mock("@/hooks/store/use-webhooks", () => ({ useWebhooks: () => held.store }));
vi.mock("@/hooks/use-route-workspace", () => ({ useRouteWorkspace: () => workspaceOf("acme", { role: 20 }) }));
vi.mock("@/hooks/store/use-member", () => ({
  useMember: () => ({ workspace: { getMemberships: () => ({ "u-ann": membershipOf("ann") }) } }),
}));
vi.mock("@/hooks/store/user", () => ({ useUser: () => ({ data: { id: "u-me" } }) }));
vi.mock("@/components/core/page-title", () => ({ PageHead: () => null }));
vi.mock("@/components/settings/content-wrapper", () => ({
  SettingsContentWrapper: ({ children }: { children: unknown }) => children,
}));
vi.mock("@/components/common/logo-spinner", () => ({ LogoSpinner: () => <p role="status">loading</p> }));

const W = "workspace_settings.settings.webhooks";
const LIST = "/acme/settings/webhooks";
const MEMBERS = "/acme/settings/members";
const webhook: Webhook = {
  id: "00000000-0000-4000-8000-000000000001",
  workspace_id: "id-acme",
  url: "http://127.0.0.1:9/hook-1",
  owner_id: "u-me",
  project: false,
  issue: true,
  cycle: false,
  module: false,
  issue_comment: false,
  is_active: true,
  disabled_reason: null,
  consecutive_failures: 0,
  failing_since: null,
  secret_available: true,
  created_at: "2026-11-30T09:00:00Z",
  updated_at: "2026-11-30T09:00:00Z",
};
const PAGE = `${LIST}/${webhook.id}`;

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

/** Each test signs in anew: SWR's cache is the module's, and a session's key names its login. */
let logins = 0;
let nerve: FakeNerve;
let host: HTMLDivElement, root: ReturnType<typeof createRoot>;
let router: ReturnType<typeof createBrowserRouter> | undefined;
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
beforeEach(() => {
  vi.useFakeTimers({ now: new Date(2026, 11, 1, 12) });
  vi.spyOn(Element.prototype, "getAnimations").mockReturnValue([]);
  signedIn();
  toasts.length = 0;
  nerve = new FakeNerve();
  const api: ApiClient = nerve.client();
  const acme = workspaceOf("acme", { role: 20 });
  held.session = { status: "signed-in", loginId: `login-${++logins}` };
  held.store = new WebhooksStore({ workspaces: [acme], getWorkspaceBySlug: () => acme }, api);
  held.where = undefined;
  held.module = undefined;
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  router?.dispose();
  router = undefined;
  vi.restoreAllMocks();
  vi.useRealTimers();
});

/** Where the router is, as it draws it, and how it came there; the user's way to move (a link's navigate). */
function Where() {
  const { pathname, search } = useLocation();
  held.where = { path: pathname + search, type: useNavigationType() };
  held.navigate = useNavigate();
  return null;
}
/** A route module's component, given its route's params as the router gives them. */
type RouteProps = { params: Readonly<Record<string, string | undefined>> };
function RouteOf({ Component }: { Component: ComponentType<RouteProps> }) {
  return (
    <>
      <Where />
      <Component params={useParams()} />
    </>
  );
}
/** The webhooks' list, the webhook's page, and the members page, whose module is held (held.module). */
const routes = (): RouteObject[] => [
  { path: ":workspaceSlug/settings/webhooks", element: <Where /> },
  {
    path: ":workspaceSlug/settings/webhooks/:webhookId",
    element: <RouteOf Component={Page as unknown as ComponentType<RouteProps>} />,
  },
  { path: ":workspaceSlug/settings/members", lazy: () => held.module! },
];
const settle = () => act(async () => vi.advanceTimersByTimeAsync(100));
async function answered(call: Call | undefined, response: Response) {
  await act(async () => call?.answer(response));
  await settle();
}
/** The webhook's page on the router made, which shows it once nerve has answered its read. */
async function shown(made: ReturnType<typeof createBrowserRouter>) {
  router = made;
  await act(async () => root.render(<RouterProvider router={made} />));
  await settle();
  await answered(nerve.to(`/api/v0/webhooks/${webhook.id}`)[0], json(200, webhook));
}
/** The webhook's page on the browser's router of the configuration given, its entry the history's last. */
function onTheBrowsers(dataStrategy: DataStrategyFunction | undefined) {
  window.history.replaceState(null, "", LIST);
  window.history.pushState(null, "", PAGE);
  return createBrowserRouter(routes(), { dataStrategy });
}
const press = async (name: string) => {
  await act(async () => [...document.querySelectorAll("button")].find((one) => one.textContent === name)!.click());
  await settle();
};
/** The deletion confirmed in its dialog: nerve's DELETE, which it answers when the test says. */
async function confirmed(): Promise<Call> {
  await press(`${W}.delete.action`);
  await press("delete");
  await act(async () => until(() => nerve.calls.some((call) => call.method === "DELETE"), "the deletion"));
  return nerve.calls.find((call) => call.method === "DELETE")!;
}
/** The user's link to the members page, whose module the router loads until the test gives it: never awaited. */
async function linkPending() {
  let release!: (module: { Component: ComponentType }) => void;
  held.module = new Promise((done) => (release = done));
  await act(async () => void held.navigate(MEMBERS));
  await settle();
  expect([router!.state.navigation.state, router!.state.navigation.location?.pathname]).toEqual(["loading", MEMBERS]);
  return async () => {
    await act(async () => release({ Component: Where }));
    await settle();
  };
}
const said = () => toasts.map((toast) => `${toast.type} ${toast.message}`);
/** The window's address, its path. */
const address = () => window.location.pathname;

describe.each(CONFIGS)("the deletion on a data router ($name)", ({ dataStrategy }) => {
  it("(c) leaves a link pending as nerve's deletion comes: nothing said, no list put in its place, the user lands where he went", async () => {
    await shown(onTheBrowsers(dataStrategy));
    const deletion = await confirmed();
    const entries = window.history.length;
    const release = await linkPending();
    await answered(deletion, noContent());
    // while his link is pending the page moves nothing: the window, the history and the router where they were
    expect
      .soft([said(), address(), window.history.length, router!.state.location.pathname])
      .toEqual([[], PAGE, entries, PAGE]);
    await release();
    expect([said(), address(), window.history.length, held.where]).toEqual([
      [],
      MEMBERS,
      entries + 1,
      { path: MEMBERS, type: "PUSH" },
    ]);
  });

  it("(e) says the deletion and puts the list in the page's place (a replace), nothing pending", async () => {
    await shown(onTheBrowsers(dataStrategy));
    const deletion = await confirmed();
    const entries = window.history.length;
    await answered(deletion, noContent());
    expect([said(), address(), window.history.length, held.where]).toEqual([
      [`success ${W}.delete.done`],
      LIST,
      entries,
      { path: LIST, type: "REPLACE" },
    ]);
  });
});

it("(f) follows the deletion on a router in memory at the webhook's page, the window elsewhere: the router's address is the one", async () => {
  window.history.replaceState(null, "", "/elsewhere");
  await shown(createMemoryRouter(routes(), { initialEntries: [PAGE] }));
  const deletion = await confirmed();
  await answered(deletion, noContent());
  expect([said(), held.where, router!.state.location.pathname, address()]).toEqual([
    [`success ${W}.delete.done`],
    { path: LIST, type: "REPLACE" },
    LIST,
    "/elsewhere",
  ]);
});
