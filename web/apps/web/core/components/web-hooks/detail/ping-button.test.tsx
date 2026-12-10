// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { Webhook, WebhookPingAccepted } from "@nerve/api-client";
import { heldChange, lateSettlingsAnswering, signedIn, switchAccount, type HeldChange } from "@/lib/auth/fake-tab";
import { refusal } from "@/lib/fake-refusal";
import { toasts } from "@/lib/fake-toast";
import { WebhookPingButton } from "./ping-button";

// A webhook's test delivery (M8 P4 spec 2.6; M8 design 3.7) as a person sends it from its page: on or off, its owner or
// not; once nerve queued it, a toast says so, and to a caller who is not its owner that its record is the owner's
// alone; nerve's refusal (the instance's deliveries off) in its own words; not pressable while it is out. It takes
// nothing over and says nothing of it. The store is a stand-in whose change nerve settles when the test says
// (fake-tab.ts, whose session the button follows nerve's answer in).

const ui = vi.hoisted(() => ({ ping: vi.fn() }));
vi.mock("@nerve/i18n", () => import("@/lib/fake-i18n"));
vi.mock("@nerve/propel/toast", () => import("@/lib/fake-toast"));
vi.mock("@/lib/auth/api-client", () => import("@/lib/auth/fake-tab"));
vi.mock("@/hooks/store/use-webhooks", () => ({ useWebhooks: () => ({ pingWebhook: ui.ping }) }));
vi.mock("@/hooks/store/user", () => ({ useUser: () => ({ data: { id: "u-me" } }) }));

const mine: Webhook = {
  id: "00000000-0000-4000-8000-000000000001",
  workspace_id: "id-acme",
  url: "http://127.0.0.1:9/hook",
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
const P = "workspace_settings.settings.webhooks.ping";
const ACCEPTED: WebhookPingAccepted = { delivery_id: "00000000-0000-4000-a000-000000000001" };
let sent: HeldChange<WebhookPingAccepted>;
let host: HTMLDivElement, root: ReturnType<typeof createRoot>;
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
beforeEach(() => {
  vi.useFakeTimers({ now: new Date(2026, 11, 1, 12) });
  signedIn();
  toasts.length = 0;
  sent = heldChange<WebhookPingAccepted>();
  ui.ping.mockReset().mockImplementation(() => sent.sent);
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

const settle = () => act(async () => vi.advanceTimersByTimeAsync(100));
const button = () => host.querySelector("button")!;
/** The page shows webhook's button; the caller presses it twice, the second time while the first is out. */
async function pressed(webhook: Webhook) {
  await act(async () => root.render(<WebhookPingButton webhook={webhook} />));
  expect([button().textContent, button().disabled]).toEqual([`${P}.action`, false]);
  await act(async () => {
    button().click();
    button().click();
  });
  await settle();
  expect(ui.ping.mock.calls).toEqual([[webhook.id]]);
  expect(button().disabled).toBe(true);
}

it.each([
  ["on", mine],
  ["off", { ...mine, is_active: false, disabled_reason: "failures" as const }],
])("says to its owner that a test delivery is queued, of a webhook %s; one at a time", async (_, webhook) => {
  await pressed(webhook);
  expect(toasts).toEqual([]);
  await act(async () => sent.answer(ACCEPTED));
  await settle();
  expect(toasts).toEqual([{ type: "success", title: "toast.success", message: `${P}.queued` }]);
  expect(button().disabled).toBe(false);
});

it("adds, to a caller who is not its owner, that its record is the owner's alone", async () => {
  await pressed({ ...mine, owner_id: "u-ann" });
  await act(async () => sent.answer(ACCEPTED));
  await settle();
  expect(toasts).toEqual([{ type: "success", title: "toast.success", message: `${P}.queued_not_owner` }]);
});

it("says nerve's refusal in its own words: the instance's deliveries are off", async () => {
  await pressed(mine);
  await act(async () => sent.refuse(refusal(409, "webhook.delivery_disabled")));
  await settle();
  expect(toasts).toEqual([{ type: "error", title: "toast.error", message: "errors.webhook_delivery_disabled" }]);
  expect(button().disabled).toBe(false);
});

it.each(lateSettlingsAnswering(ACCEPTED))(
  "says nothing of a test delivery that $settles after another tab moved this one to another account",
  async ({ settle: settleIt }) => {
    await pressed({ ...mine, owner_id: "u-ann" });
    switchAccount();
    await act(async () => settleIt(sent));
    await settle();
    expect(toasts).toEqual([]);
  }
);
