// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { act, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { createMemoryRouter, RouterProvider } from "react-router";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { Webhook, WorkspaceMember } from "@nerve/api-client";
import { heldChange, signedIn, type HeldChange } from "@/lib/auth/fake-tab";
import { toasts } from "@/lib/fake-toast";
import { membershipOf } from "@/store/member/workspace/fake-members";
import { workspaceOf } from "@/store/workspace/fake-workspaces";
import { WebhooksListItem } from "../webhooks-list-item";
import { WebhookDetail } from "./webhook-detail";

// Who owns a webhook, and what a change of another admin's does to it (M8 P4 spec 2.5, R1; M8 design 3.6): a caller
// who is not its owner reads, before anything he may change on its page, that a change of his makes him its owner, with
// its URL now; once nerve's answer made him so, he is told once more. The list's switch asks him first; its owner's
// sends at once. The page's webhook is the route's (use-route-webhook.ts, webhook-detail.test.tsx); the store is a
// stand-in whose change nerve settles when the test says. What the test draws, under a data router in memory (the
// page's deletion dialog reads the router's state, M8 P5 spec §2.11), disposed of after each test.

const held = vi.hoisted(() => ({ webhook: undefined as unknown, members: {} as Record<string, unknown> }));
const ui = vi.hoisted(() => ({ update: vi.fn() }));
vi.mock("@nerve/i18n", () => import("@/lib/fake-i18n-values"));
vi.mock("@nerve/propel/toast", () => import("@/lib/fake-toast"));
vi.mock("@/lib/auth/api-client", () => import("@/lib/auth/fake-tab"));
vi.mock("@/hooks/store/use-webhooks", () => ({ useWebhooks: () => ({ updateWebhook: ui.update }) }));
vi.mock("@/hooks/store/user", () => ({ useUser: () => ({ data: { id: "u-me" } }) }));
vi.mock("@/hooks/store/use-member", () => ({
  useMember: () => ({ workspace: { getMemberships: () => held.members } }),
}));
vi.mock("@/hooks/use-route-workspace", () => ({ useRouteWorkspace: () => workspaceOf("acme", { role: 20 }) }));
vi.mock("@/components/web-hooks/use-route-webhook", () => ({
  useRouteWebhook: () => ({ status: "found", webhook: held.webhook }),
}));

const theirs: Webhook = {
  id: "00000000-0000-4000-8000-000000000001",
  workspace_id: "id-acme",
  url: "http://127.0.0.1:9/hook",
  owner_id: "u-ann",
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
const mine: Webhook = { ...theirs, owner_id: "u-me" };
const NOTE = "workspace_settings.settings.webhooks.takeover.note";
let sent: HeldChange<Webhook>;
let host: HTMLDivElement, root: ReturnType<typeof createRoot>;
let router: ReturnType<typeof createMemoryRouter> | undefined;
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
beforeEach(() => {
  vi.useFakeTimers({ now: new Date(2026, 11, 1, 12) });
  vi.spyOn(Element.prototype, "getAnimations").mockReturnValue([]);
  signedIn();
  toasts.length = 0;
  held.members = { "u-ann": membershipOf("ann"), "u-me": membershipOf("me") } satisfies Record<string, WorkspaceMember>;
  sent = heldChange<Webhook>();
  ui.update.mockReset().mockImplementation(() => sent.sent);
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

const settle = () => act(async () => vi.advanceTimersByTimeAsync(100));
/** Draws element as the router's one page, a router of its own disposed of with the one before. */
async function drawn(element: ReactNode) {
  router?.dispose();
  const made = createMemoryRouter([{ path: "*", element }]);
  router = made;
  await act(async () => root.render(<RouterProvider router={made} />));
}
/** The page of webhook, mounted anew: the route's webhook is read as the page mounts. */
async function detail(webhook: Webhook) {
  held.webhook = webhook;
  await act(async () => root.unmount());
  root = createRoot(host);
  await drawn(<WebhookDetail webhookId={webhook.id} />);
  await settle();
}
async function listed(webhook: Webhook) {
  await drawn(
    <ul>
      <WebhooksListItem workspaceSlug="acme" webhook={webhook} />
    </ul>
  );
  await settle();
}
async function press(control: Element) {
  await act(async () => (control as HTMLElement).click());
  await settle();
}
const note = () => [...host.querySelectorAll("p")].find((one) => one.textContent?.startsWith(NOTE));
const onOff = () =>
  host.querySelector<HTMLElement>('[role="switch"][aria-label^="workspace_settings.settings.webhooks.detail.switch"]')!;
const pageButton = (name: string) => [...host.querySelectorAll("button")].find((one) => one.textContent === name)!;
const dialog = () => document.querySelector<HTMLElement>('[role="dialog"]');
const title = () => document.getElementById(dialog()?.getAttribute("aria-labelledby") ?? "")?.textContent;
const dialogButton = (name: string) =>
  [...(dialog()?.querySelectorAll("button") ?? [])].find((one) => one.textContent?.trim() === name)!;
/** Whether a comes before b on the page. */
const before = (a: Node, b: Node) => (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0;

it("tells a caller who is not its owner, before all he may change, that a change makes him its owner: its URL now", async () => {
  await detail(theirs);
  expect(note()?.textContent).toBe(`${NOTE} ${theirs.url}`);
  const changes = [
    onOff(),
    host.querySelector("form")!,
    pageButton("workspace_settings.settings.webhooks.regenerate.action"),
  ];
  expect(changes.map((change) => before(note()!, change))).toEqual([true, true, true]);
});

it("tells its owner nothing of it", async () => {
  await detail(mine);
  expect(note()).toBeUndefined();
  expect(host.textContent).not.toContain(NOTE);
});

const OWNER = "workspace_settings.settings.webhooks.owner";
it.each([
  ["you, the caller", "u-me", `${OWNER}.you`],
  ["a member of the workspace by name", "u-ann", `${OWNER}.named ann`],
  ["an account no longer in the workspace", "u-gone", `${OWNER}.left`],
])("says its owner: %s", async (_, owner_id, said) => {
  await detail({ ...theirs, owner_id });
  expect([...host.querySelectorAll("p")].find((one) => one.textContent?.startsWith(OWNER))?.textContent).toBe(said);
});

it("says once more that he owns it once nerve's answer to his save made him so; to its owner, it says nothing of it", async () => {
  await detail(theirs);
  await press(
    host.querySelector('[role="switch"][aria-label="workspace_settings.settings.webhooks.events.cycle.label"]')!
  );
  await act(async () => host.querySelector("form")!.requestSubmit());
  await settle();
  expect(ui.update.mock.calls).toEqual([[theirs.id, { cycle: true }]]);
  await act(async () => sent.answer({ ...theirs, cycle: true, owner_id: "u-me" }));
  await settle();
  const TAKEOVER = {
    type: "success",
    title: "toast.success",
    message: "workspace_settings.settings.webhooks.takeover.done",
  };
  expect(toasts).toContainEqual(TAKEOVER);
  // its owner's save
  toasts.length = 0;
  sent = heldChange<Webhook>();
  await detail(mine);
  await press(onOff());
  await act(async () => sent.answer({ ...mine, is_active: false }));
  await settle();
  expect(toasts).not.toContainEqual(TAKEOVER);
});

it("the list's switch asks a caller who is not its owner first: Cancel sends nothing, Take over sends what he chose", async () => {
  await listed(theirs);
  await press(onOff());
  expect(title()).toBe("workspace_settings.settings.webhooks.takeover.title");
  expect(dialog()!.textContent).toContain(`${NOTE} ${theirs.url}`);
  await press(dialogButton("cancel"));
  expect([dialog(), ui.update.mock.calls]).toEqual([null, []]);
  await press(onOff());
  await press(dialogButton("workspace_settings.settings.webhooks.takeover.confirm"));
  expect(ui.update.mock.calls).toEqual([[theirs.id, { is_active: false }]]);
  await act(async () => sent.answer({ ...theirs, is_active: false, owner_id: "u-me" }));
  await settle();
  expect(dialog()).toBeNull();
});

it("its owner's switch sends at once the value he chose, and is not pressable while that change is out", async () => {
  await listed(mine);
  await press(onOff());
  expect(dialog()).toBeNull();
  expect(ui.update.mock.calls).toEqual([[mine.id, { is_active: false }]]);
  expect(onOff().getAttribute("aria-disabled")).toBe("true");
  await press(onOff());
  expect(ui.update).toHaveBeenCalledOnce();
  await act(async () => sent.answer({ ...mine, is_active: false }));
  await settle();
  expect(onOff().getAttribute("aria-disabled")).not.toBe("true");
});
