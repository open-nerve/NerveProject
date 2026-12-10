// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { Webhook } from "@nerve/api-client";
import { heldChange, signedIn, type HeldChange } from "@/lib/auth/fake-tab";
import { refusal } from "@/lib/fake-refusal";
import { toasts } from "@/lib/fake-toast";
import { WebhookEditForm } from "./webhook-edit-form";

// A webhook's form on its page (M8 P4 spec 2.5, R1) as a person uses it: its URL (one rule, T4's field) and its five
// kinds of events, as the webhook was when the form opened; it sends the fields that differ from those alone, never an
// empty change, which Save is not even pressable for. Refused, nerve's reason about the URL is under it. The store is
// a stand-in whose change nerve settles when the test says (fake-tab.ts).

const ui = vi.hoisted(() => ({ update: vi.fn() }));
vi.mock("@nerve/i18n", () => import("@/lib/fake-i18n"));
vi.mock("@nerve/propel/toast", () => import("@/lib/fake-toast"));
vi.mock("@/lib/auth/api-client", () => import("@/lib/auth/fake-tab"));
vi.mock("@/hooks/store/use-webhooks", () => ({ useWebhooks: () => ({ updateWebhook: ui.update }) }));
vi.mock("@/hooks/store/user", () => ({ useUser: () => ({ data: { id: "u-me" } }) }));
vi.mock("@/hooks/store/use-member", () => ({ useMember: () => ({ workspace: { getMemberships: () => undefined } }) }));

const hook: Webhook = {
  id: "00000000-0000-4000-8000-000000000001",
  workspace_id: "id-acme",
  url: "http://127.0.0.1:9/hook",
  owner_id: "u-me",
  project: true,
  issue: false,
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
let sent: HeldChange<Webhook>;
let host: HTMLDivElement, root: ReturnType<typeof createRoot>;
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
beforeEach(() => {
  vi.useFakeTimers({ now: new Date(2026, 11, 1, 12) });
  signedIn();
  toasts.length = 0;
  sent = heldChange<Webhook>();
  ui.update.mockReset().mockImplementation(() => sent.sent);
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  vi.useRealTimers();
});

const settle = () => act(async () => vi.advanceTimersByTimeAsync(100));
const url = () => host.querySelector<HTMLInputElement>("input[inputmode='url']")!;
const save = () => [...host.querySelectorAll("button")].find((button) => button.textContent === "save")!;
const kind = (name: string) =>
  host.querySelector<HTMLElement>(
    `[role="switch"][aria-label="workspace_settings.settings.webhooks.events.${name}.label"]`
  )!;
async function render(webhook = hook) {
  await act(async () => root.render(<WebhookEditForm webhook={webhook} />));
  await settle();
}
async function fill(value: string) {
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(url(), value);
    url().dispatchEvent(new Event("input", { bubbles: true }));
  });
}
async function press(control: HTMLElement) {
  await act(async () => control.click());
  await settle();
}
async function submit() {
  await act(async () => host.querySelector("form")!.requestSubmit());
  await settle();
}

it("sends only the fields that differ from those it opened with: a kind turned on and off again is none of them", async () => {
  await render();
  expect([url().value, kind("project").getAttribute("aria-checked")]).toEqual([hook.url, "true"]);
  await fill("http://127.0.0.1:9/moved");
  await press(kind("cycle"));
  await press(kind("issue"));
  await press(kind("issue"));
  await press(kind("project"));
  await press(save());
  expect(ui.update.mock.calls).toEqual([[hook.id, { url: "http://127.0.0.1:9/moved", cycle: true, project: false }]]);
});

it("cannot be saved while nothing differs from what it opened with: Save is not pressable and nothing is sent", async () => {
  await render();
  expect(save().disabled).toBe(true);
  await press(kind("module"));
  expect(save().disabled).toBe(false);
  await press(kind("module"));
  await fill(`${hook.url}/`);
  await fill(hook.url);
  expect(save().disabled).toBe(true);
  await press(save());
  await submit();
  expect(ui.update).not.toHaveBeenCalled();
});

it("opens again with nerve's answer once saved, and says so; the next change is against that", async () => {
  await render();
  await fill("http://127.0.0.1:9/MOVED");
  await press(save());
  // nerve keeps a URL as it normalizes it
  const saved = { ...hook, url: "http://127.0.0.1:9/MOVED", updated_at: "2026-12-01T04:00:00Z" };
  await act(async () => sent.answer(saved));
  await settle();
  expect(toasts).toEqual([
    { type: "success", title: "toast.success", message: "workspace_settings.settings.webhooks.detail.saved" },
  ]);
  expect([url().value, save().disabled]).toEqual([saved.url, true]);
  sent = heldChange<Webhook>();
  await press(kind("issue_comment"));
  await press(save());
  expect(ui.update.mock.calls[1]).toEqual([hook.id, { issue_comment: true }]);
});

it.each([
  ["webhook.url_not_allowed", 422],
  ["webhook.url_unresolvable", 422],
  ["webhook.url_taken", 409],
])("says nerve's %s under the URL, which takes the focus; the form keeps what it holds", async (code, status) => {
  await render();
  await fill("http://127.0.0.1:9/taken");
  await press(save());
  await act(async () => sent.refuse(refusal(status, code)));
  await settle();
  expect(url().getAttribute("aria-invalid")).toBe("true");
  expect(host.textContent).toContain(`errors.${code.replace(".", "_")}`);
  expect(document.activeElement).toBe(url());
  expect([url().value, toasts]).toEqual(["http://127.0.0.1:9/taken", []]);
});

it("says the page's one rule under the URL, sending nothing: a URL left blank", async () => {
  await render();
  await fill("   ");
  await press(save());
  expect(url().getAttribute("aria-invalid")).toBe("true");
  expect(host.textContent).toContain("workspace_settings.settings.webhooks.modal.error");
  expect(ui.update).not.toHaveBeenCalled();
});
