// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { act, useState } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { Webhook } from "@nerve/api-client";
import { heldChange, lateSettlingsAnswering, signedIn, switchAccount, type HeldChange } from "@/lib/auth/fake-tab";
import { refusal } from "@/lib/fake-refusal";
import { toasts } from "@/lib/fake-toast";
import type { CreatedWebhook } from "@/store/workspace/webhooks.store";
import { RegenerateSecretModal } from "./regenerate-secret-modal";

// The dialog that gives a webhook a new secret (M8 P4 spec 2.5, R1, R3) as a person uses it: it asks first, saying
// what a new secret does, and to a caller who is not the webhook's owner that he takes it over; confirmed, it shows the
// new secret this once, which only its Close closes and which goes with the dialog. The store is a stand-in whose change
// nerve settles when the test says (fake-tab.ts, whose session the dialog follows its answer in); the clipboard too.

const ui = vi.hoisted(() => ({ regenerate: vi.fn(), clipboard: vi.fn() }));
vi.mock("@nerve/i18n", () => import("@/lib/fake-i18n"));
vi.mock("@nerve/propel/toast", () => import("@/lib/fake-toast"));
vi.mock("@/lib/auth/api-client", () => import("@/lib/auth/fake-tab"));
vi.mock("@/hooks/store/use-webhooks", () => ({ useWebhooks: () => ({ regenerateSecret: ui.regenerate }) }));
vi.mock("@/hooks/store/user", () => ({ useUser: () => ({ data: { id: "u-me" } }) }));
vi.mock("@/hooks/store/use-member", () => ({ useMember: () => ({ workspace: { getMemberships: () => undefined } }) }));
vi.mock("@nerve/utils", async (original) => ({
  ...(await original<typeof import("@nerve/utils")>()),
  copyTextToClipboard: ui.clipboard,
}));

/** The new secret nerve answers with, this once. */
const SECRET = "nrv_whs_QSBuZXcgc2VjcmV0OiB0aGUgb2xkIG9uZSBzdG9wcyBub3c";
const hook: Webhook = {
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
const close = vi.fn();
let sent: HeldChange<CreatedWebhook>;
let host: HTMLDivElement, root: ReturnType<typeof createRoot>;
/** What Headless UI waits for before a closed dialog's content goes: nothing, unless a test holds its leaving. */
let leaving: { finished: Promise<void> }[];
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
beforeEach(() => {
  vi.useFakeTimers({ now: new Date(2026, 11, 1, 12) });
  leaving = [];
  vi.stubGlobal("CSSTransition", Object);
  vi.spyOn(Element.prototype, "getAnimations").mockImplementation(() => leaving as unknown as Animation[]);
  signedIn();
  toasts.length = 0;
  close.mockReset();
  sent = heldChange<CreatedWebhook>();
  ui.regenerate.mockReset().mockImplementation(() => sent.sent);
  ui.clipboard.mockReset().mockResolvedValue(undefined);
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

/** The webhook's page as far as the dialog goes: its control that opens it, and its leaving the dialog (away). */
function Page({ webhook }: { webhook: Webhook }) {
  const [shown, setShown] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setShown(true)}>
        opener
      </button>
      <button type="button" onClick={() => setShown(false)}>
        away
      </button>
      <RegenerateSecretModal
        isOpen={shown}
        webhook={webhook}
        onClose={() => {
          close();
          setShown(false);
        }}
      />
    </>
  );
}
const R = "workspace_settings.settings.webhooks.regenerate";
const settle = () => act(async () => vi.advanceTimersByTimeAsync(100));
const pageButton = (name: string) => [...host.querySelectorAll("button")].find((one) => one.textContent === name)!;
const dialog = () => document.querySelector<HTMLElement>('[role="dialog"]');
const title = () => document.getElementById(dialog()?.getAttribute("aria-labelledby") ?? "")?.textContent;
const button = (name: string) =>
  [...(dialog()?.querySelectorAll("button") ?? [])].find((one) => one.textContent?.trim() === name)!;
async function press(control: HTMLElement) {
  await act(async () => control.click());
  await settle();
}
async function open(webhook = hook) {
  await act(async () => root.render(<Page webhook={webhook} />));
  await press(pageButton("opener"));
  expect(dialog()).not.toBeNull();
}
/** The dialog opened and confirmed: the new secret is asked for. */
async function confirmed(webhook = hook) {
  await open(webhook);
  await press(button(`${R}.confirm`));
  expect(ui.regenerate.mock.calls).toEqual([[webhook.id]]);
}
const answer = async (webhook = hook) => {
  await act(async () => sent.answer({ webhook, secret: SECRET }));
  await settle();
};
const escape = async () => {
  await act(async () =>
    (document.activeElement ?? document.body).dispatchEvent(
      new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true })
    )
  );
  await settle();
};
const backdropClick = async () => {
  const backdrop = document.querySelector<HTMLElement>('[data-headlessui-state][class*="bg-backdrop"]')!;
  await act(async () => {
    backdrop.dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));
    backdrop.click();
  });
  await settle();
};
/** Whether the secret is anywhere in the document: its text, its markup, a field's value. */
const anywhere = () =>
  document.body.innerHTML.includes(SECRET) ||
  [...document.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>("input, textarea")].some((field) =>
    field.value.includes(SECRET)
  );

it("sends nothing until it is confirmed: named, it says the old secret stops at once; Cancel leaves it", async () => {
  await open();
  expect(title()).toBe(`${R}.title`);
  expect(dialog()!.textContent).toContain(`${R}.body`);
  expect(dialog()!.textContent).not.toContain("workspace_settings.settings.webhooks.takeover.note");
  await press(button("cancel"));
  expect([close.mock.calls.length, dialog(), ui.regenerate.mock.calls]).toEqual([1, null, []]);
});

it("shows the new secret once nerve gave it: named, focused, copied with a toast that does not hold it", async () => {
  await confirmed();
  expect(anywhere()).toBe(false);
  await answer();
  expect(title()).toBe(`${R}.done`);
  const shown = button(`${SECRET}workspace_settings.settings.webhooks.created.copy`);
  expect(document.activeElement).toBe(shown);
  await press(shown);
  expect(ui.clipboard.mock.calls).toEqual([[SECRET]]);
  expect(JSON.stringify(toasts)).not.toContain(SECRET);
  await escape();
  await backdropClick();
  expect([close.mock.calls.length, dialog()!.textContent?.includes(SECRET)]).toEqual([0, true]);
  await press(button("close"));
  expect([close.mock.calls.length, dialog(), anywhere()]).toEqual([1, null, false]);
  expect(document.activeElement).toBe(pageButton("opener"));
});

it("tells a caller who is not the webhook's owner that he takes it over, and once more when nerve made him so", async () => {
  const theirs = { ...hook, owner_id: "u-ann" };
  await confirmed(theirs);
  expect(dialog()!.textContent).toContain(`workspace_settings.settings.webhooks.takeover.note`);
  await answer({ ...theirs, owner_id: "u-me" });
  expect(toasts).toEqual([
    { type: "success", title: "toast.success", message: "workspace_settings.settings.webhooks.takeover.done" },
  ]);
});

it("asks again, with no secret, while what the last opening showed is still on its way out", async () => {
  await confirmed();
  await answer();
  leaving = [{ finished: new Promise(() => undefined) }];
  await press(button("close"));
  expect(anywhere()).toBe(true);
  await press(pageButton("opener"));
  await act(async () => vi.advanceTimersByTimeAsync(1000));
  expect([title(), anywhere()]).toEqual([`${R}.title`, false]);
});

it("takes the secret away a moment after its dialog closes, though the closing never ends", async () => {
  await confirmed();
  await answer();
  leaving = [{ finished: new Promise(() => undefined) }];
  await press(button("close"));
  expect(anywhere()).toBe(true);
  await act(async () => vi.advanceTimersByTimeAsync(300));
  expect(anywhere()).toBe(false);
});

it("is not closed by an Escape that comes with the secret, before the page has shown it", async () => {
  await confirmed();
  await act(async () => {
    sent.answer({ webhook: hook, secret: SECRET });
    await vi.advanceTimersByTimeAsync(0);
    expect(anywhere()).toBe(false);
    document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
  });
  await settle();
  expect([close.mock.calls.length, anywhere()]).toEqual([0, true]);
});

it("says why nerve refused a new secret after its page was left", async () => {
  await confirmed();
  await act(async () => root.render(null));
  await act(async () => sent.refuse(refusal(404, "webhook.not_found")));
  expect(toasts).toEqual([{ type: "error", title: "toast.error", message: "errors.webhook_not_found" }]);
});

it("draws no secret of a new secret given after its dialog was closed and opened again", async () => {
  await confirmed();
  await press(pageButton("away"));
  await press(pageButton("opener"));
  await answer();
  expect(title()).toBe(`${R}.title`);
  expect(anywhere()).toBe(false);
});

it.each(lateSettlingsAnswering({ webhook: { ...hook, owner_id: "u-me" }, secret: SECRET }))(
  "draws nothing of a new secret that $settles after another tab moved this one to another account",
  async ({ settle: settleIt }) => {
    await confirmed({ ...hook, owner_id: "u-ann" });
    switchAccount();
    await act(async () => settleIt(sent));
    await settle();
    expect(title()).toBe(`${R}.title`);
    expect(anywhere()).toBe(false);
    expect(toasts).toEqual([]);
  }
);

it("says nerve's refusal in a toast, the dialog kept to try again; nothing closes it while the change is out", async () => {
  await confirmed();
  await escape();
  expect([close.mock.calls.length, button("cancel").disabled]).toEqual([0, true]);
  await act(async () => sent.refuse(refusal(404, "webhook.not_found")));
  await settle();
  expect(toasts).toEqual([{ type: "error", title: "toast.error", message: "errors.webhook_not_found" }]);
  expect([title(), button("cancel").disabled]).toEqual([`${R}.title`, false]);
});
