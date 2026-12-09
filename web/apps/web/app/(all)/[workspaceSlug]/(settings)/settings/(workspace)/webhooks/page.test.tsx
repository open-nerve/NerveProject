// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { act, type ComponentType } from "react";
import { createRoot } from "react-dom/client";
import { MemoryRouter, Route, Routes, useParams } from "react-router";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { ApiClient, Webhook, Workspace, WorkspaceMember } from "@nerve/api-client";
import { FakeNerve, json, problem } from "@/lib/auth/fake-nerve";
import { until } from "@/lib/auth/fake-time";
import type { SessionState } from "@/lib/auth/token-manager";
import { membershipOf } from "@/store/member/workspace/fake-members";
import { WebhooksStore } from "@/store/workspace/webhooks.store";
import { workspaceOf } from "@/store/workspace/fake-workspaces";
import Page from "./page";

// A workspace's webhooks page (M8 P4 spec 2.4): its admin's alone, who alone it fetches them for (the settings' layout
// keeps anyone else out, NotAuthorizedView); a wait for them, why nerve could not read them with a retry, that there
// are none, or each with its URL, whether it is on (why not) and its owner. The tab's session and the stores of each
// are this test's: the real store and SWR, against a fake nerve each session's client sends to with its own token. The
// dialog that creates one is create-webhook-modal.test.tsx.

const held = vi.hoisted(() => ({
  session: { status: "signed-out" } as SessionState,
  store: undefined as unknown,
  workspace: null as Workspace | null,
  members: {} as Record<string, WorkspaceMember>,
}));
vi.mock("@nerve/i18n", () => import("@/lib/fake-i18n-values"));
vi.mock("@/lib/auth/api-client", () => import("@/lib/auth/fake-tab"));
vi.mock("@/lib/auth/use-session", () => ({ useSession: () => held.session }));
vi.mock("@/hooks/store/use-webhooks", () => ({ useWebhooks: () => held.store }));
vi.mock("@/hooks/use-route-workspace", () => ({ useRouteWorkspace: () => held.workspace }));
vi.mock("@/hooks/store/use-member", () => ({
  useMember: () => ({ workspace: { getMemberships: () => held.members } }),
}));
vi.mock("@/hooks/store/user", () => ({ useUser: () => ({ data: { id: "u-me" } }) }));
vi.mock("./header", () => ({ WebhooksWorkspaceSettingsHeader: () => null }));
vi.mock("@/components/core/page-title", () => ({ PageHead: () => null }));
vi.mock("@/components/settings/content-wrapper", () => ({
  SettingsContentWrapper: ({ children }: { children: unknown }) => children,
}));
vi.mock("@/components/ui/loader/settings/web-hook", () => ({
  WebhookSettingsLoader: () => <p role="status">loading</p>,
}));
vi.mock("@nerve/propel/empty-state", () => ({
  EmptyStateCompact: ({ title, actions }: { title: string; actions?: { label: string }[] }) =>
    [title, ...(actions ?? []).map((action) => `[${action.label}]`)].join(" "),
}));
vi.mock("@/components/web-hooks/create-webhook-modal", () => ({ CreateWebhookModal: () => null }));

const LIST = "/api/v0/workspaces/acme/webhooks";
const admin = workspaceOf("acme", { role: 20 });
/** Each test signs in anew: SWR's cache is the module's, and a session's key names its login. */
let logins = 0;

/** The n-th webhook of acme's, as nerve lists it; fields say otherwise. */
function webhookOf(n: number, fields: Partial<Webhook> = {}): Webhook {
  return {
    id: `00000000-0000-4000-8000-00000000000${n}`,
    workspace_id: admin.id,
    url: `http://127.0.0.1:9/hook-${n}`,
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
    ...fields,
  };
}

let nerve: FakeNerve;
let host: HTMLDivElement, root: ReturnType<typeof createRoot>;
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
beforeEach(() => {
  vi.useFakeTimers({ now: new Date(2026, 11, 1, 12) });
  nerve = new FakeNerve();
  held.members = { "u-ann": membershipOf("ann"), "u-bob": membershipOf("bob", { is_active: false }) };
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  vi.useRealTimers();
});

/** A session of the tab, signed in as a login of its own, and its stores: their client sends with its token. */
function signIn(workspace: Workspace) {
  const loginId = `login-${++logins}`;
  const api: ApiClient = nerve.client();
  api.use({
    onRequest: ({ request }) => {
      request.headers.set("Authorization", `Bearer ${loginId}`);
      return request;
    },
  });
  Object.assign(held, {
    session: { status: "signed-in", loginId },
    workspace,
    store: new WebhooksStore({ workspaces: [workspace], getWorkspaceBySlug: () => workspace }, api),
  });
  return { api, loginId };
}

/** A route module's component, given its route's params as the router gives them. */
type RouteProps = { params: Readonly<Record<string, string | undefined>> };
function RouteOf({ Component }: { Component: ComponentType<RouteProps> }) {
  return <Component params={useParams()} />;
}
async function render() {
  await act(async () =>
    root.render(
      <MemoryRouter initialEntries={["/acme/settings/webhooks"]}>
        <Routes>
          <Route
            path=":workspaceSlug/settings/webhooks"
            element={<RouteOf Component={Page as unknown as ComponentType<RouteProps>} />}
          />
        </Routes>
      </MemoryRouter>
    )
  );
  await settle();
}
const settle = () => act(async () => vi.advanceTimersByTimeAsync(100));
const text = () => host.textContent ?? "";
const reads = () => nerve.calls.filter((call) => call.path === LIST);
/** nerve answers the k-th read of the list with response. */
async function answer(k: number, response: Response) {
  await act(async () => until(() => reads().length > k, `read ${k}`));
  await act(async () => reads()[k]?.answer(response));
  await settle();
}
/** The rows: each its link, and what the row says. */
const rows = () =>
  [...host.querySelectorAll("li")].map((row) => ({
    href: row.querySelector("a")?.getAttribute("href"),
    text: row.textContent,
  }));

it("fetches nothing for a member of the workspace: no read of its webhooks", async () => {
  signIn(workspaceOf("acme", { role: 15 }));
  await render();
  await act(async () => vi.advanceTimersByTimeAsync(1_000));
  expect(reads()).toEqual([]);
});

it("fetches its admin the webhooks once, a wait until nerve answers; none, it says so with the way to create one", async () => {
  const { loginId } = signIn(admin);
  await render();
  expect(reads().map((call) => call.authorization)).toEqual([`Bearer ${loginId}`]);
  expect(host.querySelector('[role="status"]')?.textContent).toBe("loading");
  await answer(0, json(200, { data: [] }));
  await act(async () => vi.advanceTimersByTimeAsync(1_000));
  expect(reads()).toHaveLength(1);
  expect(host.querySelector('[role="status"]')).toBeNull();
  expect(text()).toContain("settings_empty_state.webhooks.title [settings_empty_state.webhooks.cta_primary]");
});

it("says why nerve could not read them, with a retry that reads them again", async () => {
  signIn(admin);
  await render();
  await answer(0, problem(503, "server_busy"));
  expect(host.querySelector('[role="alert"]')?.textContent).toBe("workspace_settings.settings.webhooks.load_failed");
  const retry = [...host.querySelectorAll("button")].find((button) => button.textContent === "common.retry")!;
  await act(async () => retry.click());
  await answer(1, json(200, { data: [webhookOf(1)] }));
  expect(host.querySelector('[role="alert"]')).toBeNull();
  expect(rows().map((row) => row.href)).toEqual([`/acme/settings/webhooks/${webhookOf(1).id}`]);
});

it("lists each with its URL, linking to its page, whether it is on and why not, and its owner: you, for the caller", async () => {
  signIn(admin);
  await render();
  const off = (n: number, reason: Webhook["disabled_reason"], owner: string) =>
    webhookOf(n, { is_active: false, disabled_reason: reason, owner_id: owner });
  const listed = [
    webhookOf(1),
    off(2, "failures", "u-ann"),
    off(3, "owner_not_admin", "u-bob"),
    off(4, "secret_unavailable", "u-gone"),
    off(5, "backlog", "u-me"),
    off(6, null, "u-me"),
  ];
  await answer(0, json(200, { data: listed }));
  const STATUS = "workspace_settings.settings.webhooks.status";
  const OWNER = "workspace_settings.settings.webhooks.owner";
  expect(rows()).toEqual([
    { href: `/acme/settings/webhooks/${listed[0]!.id}`, text: `${listed[0]!.url}${STATUS}.on${OWNER}.you` },
    { href: `/acme/settings/webhooks/${listed[1]!.id}`, text: `${listed[1]!.url}${STATUS}.failures${OWNER}.named ann` },
    {
      href: `/acme/settings/webhooks/${listed[2]!.id}`,
      text: `${listed[2]!.url}${STATUS}.owner_not_admin${OWNER}.left`,
    },
    {
      href: `/acme/settings/webhooks/${listed[3]!.id}`,
      text: `${listed[3]!.url}${STATUS}.secret_unavailable${OWNER}.left`,
    },
    { href: `/acme/settings/webhooks/${listed[4]!.id}`, text: `${listed[4]!.url}${STATUS}.backlog${OWNER}.you` },
    { href: `/acme/settings/webhooks/${listed[5]!.id}`, text: `${listed[5]!.url}${STATUS}.off${OWNER}.you` },
  ]);
});

it("after a change of session, reads them again with the new session's token and shows none of the one before", async () => {
  const x = signIn(admin);
  await render();
  await answer(0, json(200, { data: [webhookOf(1)] }));
  expect(text()).toContain(webhookOf(1).url);
  // another tab signed another account in: this tab's session and stores are the new one's, the old client is cut
  FakeNerve.replaceSession(x.api);
  const y = signIn(admin);
  await render();
  expect(reads().map((call) => call.authorization)).toEqual([`Bearer ${x.loginId}`, `Bearer ${y.loginId}`]);
  expect(text()).not.toContain(webhookOf(1).url);
  await answer(1, json(200, { data: [webhookOf(2)] }));
  expect(rows().map((row) => row.href)).toEqual([`/acme/settings/webhooks/${webhookOf(2).id}`]);
});
