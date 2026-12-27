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
import { workspaceOf } from "@/store/workspace/fake-workspaces";
import { CreateWebhookModal } from "./create-webhook-modal";

// The dialog that creates a webhook (M8 P4 spec 2.4, R3) as a person uses it: its URL field, the five kinds of events
// and whether it is on; refused, it stays with what it holds; created, it shows the webhook's secret this once, which
// only its Close closes, and which goes with the dialog. The store is a stand-in whose create nerve settles when the
// test says (fake-tab.ts, whose session the dialog follows its answer in); the clipboard a stand-in.

const ui = vi.hoisted(() => ({ create: vi.fn(), clipboard: vi.fn() }));
vi.mock("@nerve/i18n", () => import("@/lib/fake-i18n"));
vi.mock("@nerve/propel/toast", () => import("@/lib/fake-toast"));
vi.mock("@/lib/auth/api-client", () => import("@/lib/auth/fake-tab"));
vi.mock("@/hooks/store/use-webhooks", () => ({ useWebhooks: () => ({ createWebhook: ui.create }) }));
vi.mock("@/hooks/use-route-workspace", () => ({ useRouteWorkspace: () => workspaceOf("acme", { role: 20 }) }));
vi.mock("@nerve/utils", async (original) => ({
  ...(await original<typeof import("@nerve/utils")>()),
  copyTextToClipboard: ui.clipboard,
}));

/** The secret nerve answers the create with, this once. */
const SECRET = "nrv_whs_S2VlcCB0aGlzIHNlY3JldDogaXQgc2hvd3Mgb25jZQ";
const hook: Webhook = {
  id: "00000000-0000-4000-8000-000000000001",
  workspace_id: "id-acme",
  url: "http://127.0.0.1:9/hook",
  owner_id: "u-me",
  project: true,
  issue: true,
  cycle: false,
  module: false,
  issue_comment: false,
  is_active: true,
  disabled_reason: null,
  consecutive_failures: 0,
  failing_since: null,
  secret_available: true,
  created_at: "2026-12-01T04:00:00Z",
  updated_at: "2026-12-01T04:00:00Z",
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
  ui.create.mockReset().mockImplementation(() => sent.sent);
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

/** The list page as far as the dialog goes: its control that opens it, and its leaving the dialog (away). */
function Page() {
  const [shown, setShown] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setShown(true)}>
        opener
      </button>
      <button type="button" onClick={() => setShown(false)}>
        away
      </button>
      <CreateWebhookModal
        isOpen={shown}
        onClose={() => {
          close();
          setShown(false);
        }}
      />
    </>
  );
}
const settle = () => act(async () => vi.advanceTimersByTimeAsync(100));
const pageButton = (name: string) => [...host.querySelectorAll("button")].find((one) => one.textContent === name)!;
const dialog = () => document.querySelector<HTMLElement>('[role="dialog"]');
const title = () => document.getElementById(dialog()?.getAttribute("aria-labelledby") ?? "")?.textContent;
const button = (name: string) =>
  [...(dialog()?.querySelectorAll("button") ?? [])].find((one) => one.textContent?.trim() === name)!;
const url = () => dialog()?.querySelector<HTMLInputElement>("input[inputmode='url']") ?? null;
const switchOf = (name: string) => dialog()!.querySelector<HTMLElement>(`[role="switch"][aria-label="${name}"]`)!;
const KIND = "workspace_settings.settings.webhooks.events";
const ACTIVE = "workspace_settings.settings.webhooks.form.active";
async function open() {
  await act(async () => {
    pageButton("opener").focus();
    pageButton("opener").click();
  });
  await settle();
  expect(dialog()).not.toBeNull();
}
async function fill(value: string) {
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(url(), value);
    url()!.dispatchEvent(new Event("input", { bubbles: true }));
  });
}
async function press(control: HTMLElement) {
  await act(async () => control.click());
  await settle();
}
async function submit() {
  await act(async () => dialog()!.querySelector("form")!.requestSubmit());
  await settle();
}
/** The dialog opened, a URL filled and sent. */
async function sentOne() {
  await act(async () => root.render(<Page />));
  await open();
  await fill(hook.url);
  await submit();
  expect(ui.create).toHaveBeenCalledOnce();
}
const answer = async () => {
  await act(async () => sent.answer({ webhook: hook, secret: SECRET }));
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

it("is named by its title with the focus on the URL; sends the URL, each of the five kinds and whether it is on", async () => {
  await act(async () => root.render(<Page />));
  await open();
  expect(title()).toBe("workspace_settings.settings.webhooks.modal.title");
  expect(document.activeElement).toBe(url());
  const kinds = ["project", "issue", "cycle", "module", "issue_comment"];
  expect(kinds.map((kind) => switchOf(`${KIND}.${kind}.label`).getAttribute("aria-checked"))).toEqual(
    kinds.map(() => "false")
  );
  expect(switchOf(ACTIVE).getAttribute("aria-checked")).toBe("true");
  await fill(hook.url);
  await press(switchOf(`${KIND}.issue.label`));
  await press(switchOf(`${KIND}.project.label`));
  await press(switchOf(ACTIVE));
  await submit();
  await submit();
  expect(ui.create.mock.calls).toEqual([
    [
      "acme",
      {
        url: hook.url,
        project: true,
        issue: true,
        cycle: false,
        module: false,
        issue_comment: false,
        is_active: false,
      },
    ],
  ]);
});

it("shows the secret once nerve created the webhook: named, focused, copied with a toast that does not hold it", async () => {
  await sentOne();
  expect(anywhere()).toBe(false);
  await answer();
  expect(title()).toBe("workspace_settings.settings.webhooks.created.title");
  expect(dialog()!.textContent).toContain(SECRET);
  expect(dialog()!.textContent).toContain("workspace_settings.settings.webhooks.created.once");
  const shown = button(`${SECRET}workspace_settings.settings.webhooks.created.copy`);
  expect(document.activeElement).toBe(shown);
  await press(shown);
  expect(ui.clipboard.mock.calls).toEqual([[SECRET]]);
  expect(toasts).toEqual([
    {
      type: "success",
      title: "toast.success",
      message: "workspace_settings.settings.webhooks.toasts.secret_key_copied.message",
    },
  ]);
  expect(JSON.stringify(toasts)).not.toContain(SECRET);
});

it("closes the secret's screen by its Close alone: Escape and the backdrop leave it, Close takes the secret away", async () => {
  await sentOne();
  await answer();
  await escape();
  await backdropClick();
  expect(close).not.toHaveBeenCalled();
  expect(dialog()!.textContent).toContain(SECRET);
  await press(button("close"));
  expect(close).toHaveBeenCalledOnce();
  expect(dialog()).toBeNull();
  expect(document.activeElement).toBe(pageButton("opener"));
  expect(anywhere()).toBe(false);
});

it("opens again with an empty form and no secret", async () => {
  await sentOne();
  await answer();
  await press(button("close"));
  await act(async () => vi.advanceTimersByTimeAsync(1000));
  await open();
  expect(title()).toBe("workspace_settings.settings.webhooks.modal.title");
  expect(url()!.value).toBe("");
  expect(anywhere()).toBe(false);
});

it("opens with an empty form and no secret while what the last opening showed is still on its way out", async () => {
  await sentOne();
  await answer();
  leaving = [{ finished: new Promise(() => undefined) }];
  await press(button("close"));
  expect(anywhere()).toBe(true);
  await open();
  await act(async () => vi.advanceTimersByTimeAsync(1000));
  expect([title(), url()?.value, anywhere()]).toEqual(["workspace_settings.settings.webhooks.modal.title", "", false]);
});

it("takes the secret away a moment after its dialog closes, though the closing never ends", async () => {
  await sentOne();
  await answer();
  leaving = [{ finished: new Promise(() => undefined) }];
  await press(button("close"));
  expect(anywhere()).toBe(true);
  await act(async () => vi.advanceTimersByTimeAsync(300));
  expect(anywhere()).toBe(false);
});

it("is not closed by an Escape that comes with the secret, before the page has shown it", async () => {
  await sentOne();
  await act(async () => {
    sent.answer({ webhook: hook, secret: SECRET });
    await vi.advanceTimersByTimeAsync(0);
    expect(anywhere()).toBe(false);
    document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
  });
  await settle();
  expect([close.mock.calls.length, anywhere()]).toEqual([0, true]);
});

it("says why nerve refused a webhook after its page was left", async () => {
  await sentOne();
  await act(async () => root.render(null));
  await act(async () => sent.refuse(refusal(409, "webhook.limit_reached")));
  expect(toasts).toEqual([{ type: "error", title: "toast.error", message: "errors.webhook_limit_reached" }]);
});

it("draws no secret of a create answered after its dialog was closed and opened again", async () => {
  await sentOne();
  await press(pageButton("away"));
  await open();
  await answer();
  expect(title()).toBe("workspace_settings.settings.webhooks.modal.title");
  expect(url()!.value).toBe("");
  expect(anywhere()).toBe(false);
});

it.each(lateSettlingsAnswering({ webhook: hook, secret: SECRET }))(
  "draws nothing of a create that $settles after another tab moved this one to another account",
  async ({ settle: settleIt }) => {
    await sentOne();
    switchAccount();
    await act(async () => settleIt(sent));
    await settle();
    expect(title()).toBe("workspace_settings.settings.webhooks.modal.title");
    expect(anywhere()).toBe(false);
    expect(toasts).toEqual([]);
    expect(url()!.getAttribute("aria-invalid")).not.toBe("true");
  }
);

it("says the workspace's limit in a toast, the form as it was; sent again and created, shows the secret", async () => {
  await sentOne();
  await act(async () => sent.refuse(refusal(409, "webhook.limit_reached")));
  await settle();
  expect(toasts).toEqual([{ type: "error", title: "toast.error", message: "errors.webhook_limit_reached" }]);
  expect(title()).toBe("workspace_settings.settings.webhooks.modal.title");
  expect(url()!.value).toBe(hook.url);
  expect(url()!.getAttribute("aria-invalid")).not.toBe("true");
  sent = heldChange<CreatedWebhook>();
  await submit();
  expect(ui.create).toHaveBeenCalledTimes(2);
  await answer();
  expect(title()).toBe("workspace_settings.settings.webhooks.created.title");
});

it.each([
  ["webhook.url_not_allowed", 422],
  ["webhook.url_unresolvable", 422],
  ["webhook.url_taken", 409],
])("says nerve's %s under the URL, which takes the focus; the dialog stays", async (code, status) => {
  await sentOne();
  await act(async () => sent.refuse(refusal(status, code)));
  await settle();
  expect(url()!.getAttribute("aria-invalid")).toBe("true");
  expect(dialog()!.textContent).toContain(`errors.${code.replace(".", "_")}`);
  expect(document.activeElement).toBe(url());
  expect([toasts, close.mock.calls]).toEqual([[], []]);
});

it("closes the form on Escape and Cancel, giving the focus back; neither while the create is out", async () => {
  await act(async () => root.render(<Page />));
  await open();
  await escape();
  expect(close).toHaveBeenCalledOnce();
  expect(document.activeElement).toBe(pageButton("opener"));
  await open();
  await press(button("common.cancel"));
  expect(close).toHaveBeenCalledTimes(2);
  close.mockReset();
  await open();
  await fill(hook.url);
  await submit();
  await escape();
  expect(button("common.cancel").disabled).toBe(true);
  expect(close).not.toHaveBeenCalled();
  expect(dialog()).not.toBeNull();
});
