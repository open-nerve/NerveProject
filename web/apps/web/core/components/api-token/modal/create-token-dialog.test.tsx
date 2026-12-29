// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { act, useState } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { ApiTokenCreated } from "@nerve/api-client";
import { isHeld } from "@/components/common/fake-held-input";
import { button, dialog, draw, escape, find, host, press, settle, type } from "@/lib/fake-dom";
import { heldChange, type HeldChange, lateSettlingsAnswering, switchAccount } from "@/lib/auth/fake-tab";
import { refusal } from "@/lib/fake-refusal";
import { toasts } from "@/lib/fake-toast";
import { CreateApiTokenModal } from "./create-token-modal";

// The dialog that creates an API token as a person uses it: its form; refused, it stays with what it holds; created, it
// shows the token this once and downloads it, and the token goes with the dialog. The store is a stand-in whose create
// nerve settles when the test says (fake-tab.ts, whose session the dialog follows its answer in); the clipboard and the
// download too.

const ui = vi.hoisted(() => ({ create: vi.fn(), clipboard: vi.fn(), download: vi.fn() }));
vi.mock("@/hooks/store/user", () => ({ useApiTokens: () => ({ createToken: ui.create }) }));
vi.mock("@/components/dropdowns/date", () => ({ DateDropdown: () => null }));
vi.mock("@nerve/utils", async (original) => ({
  ...(await original<typeof import("@nerve/utils")>()),
  copyTextToClipboard: ui.clipboard,
  csvDownload: ui.download,
}));

/** The token nerve answers the create with, this once. */
const SECRET = "nrv_pat_S2VlcCB0aGlzIHRva2VuOiBpdCBzaG93cyBvbmNl";
const created: ApiTokenCreated = {
  id: "t-deploy",
  label: "deploy",
  description: "",
  expires_at: null,
  last_used_at: null,
  created_at: "2026-12-01T04:00:00Z",
  token: SECRET,
};
const close = vi.fn();
let sent: HeldChange<ApiTokenCreated>;
/** What Headless UI waits for before a closed dialog's content goes: nothing, unless a test holds its leaving. */
let leaving: { finished: Promise<void> }[];
beforeEach(() => {
  vi.useFakeTimers({ now: new Date(2026, 11, 1, 12) });
  leaving = [];
  vi.stubGlobal("CSSTransition", Object);
  vi.spyOn(Element.prototype, "getAnimations").mockImplementation(() => leaving as unknown as Animation[]);
  close.mockReset();
  sent = heldChange<ApiTokenCreated>();
  ui.create.mockReset().mockImplementation(() => sent.sent);
  ui.clipboard.mockReset().mockResolvedValue(undefined);
  ui.download.mockReset();
});
afterEach(() => {
  vi.unstubAllEnvs();
});

/** The tokens' page as far as the dialog goes: its control that opens it, and its leaving the dialog (away). */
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
      <CreateApiTokenModal
        isOpen={shown}
        onClose={() => {
          close();
          setShown(false);
        }}
      />
    </>
  );
}
const SETTINGS = "workspace_settings.settings.api_tokens";
const FORM = `${SETTINGS}.create_token`;
const title = () => document.getElementById(dialog()?.getAttribute("aria-labelledby") ?? "")?.textContent;
const label = () => dialog()?.querySelector<HTMLInputElement>('input[aria-label="title"]') ?? null;
async function open() {
  await press("opener");
  expect(dialog()).not.toBeNull();
}
async function submit() {
  await act(async () => dialog()!.querySelector("form")!.requestSubmit());
  await settle();
}
/** The dialog opened, a token that never expires named and sent. */
async function sentOne() {
  await draw(<Page />);
  await open();
  await type(label(), created.label);
  await press(dialog()!.querySelector<HTMLElement>('[role="switch"]'));
  await submit();
  expect(ui.create.mock.calls).toEqual([[{ label: created.label, description: "", expires_at: null }]]);
}
const answer = async () => {
  await act(async () => sent.answer(created));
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
/** Whether the token is anywhere in the document: its text, its markup, a field's value. */
const anywhere = () =>
  document.body.innerHTML.includes(SECRET) ||
  [...document.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>("input, textarea")].some((field) =>
    field.value.includes(SECRET)
  );

it("shows the token once nerve created it: named, focused, downloaded, copied with a toast that does not hold it", async () => {
  await sentOne();
  expect([title(), anywhere()]).toEqual([FORM, false]);
  await answer();
  expect(title()).toBe("workspace_settings.key_created");
  expect(document.activeElement).toBe(find("button", SECRET, dialog()));
  expect(ui.download).toHaveBeenCalledOnce();
  await press(SECRET, dialog());
  expect(ui.clipboard.mock.calls).toEqual([[SECRET]]);
  expect(toasts).toHaveLength(1);
  expect(JSON.stringify(toasts)).not.toContain(SECRET);
});

it("holds the token until it is copied: the browser asks before a reload", async () => {
  await sentOne();
  await answer();
  expect(isHeld()).toBe(true);
  await press(SECRET, dialog());
  expect(isHeld()).toBe(false);
});

it("downloads the token in the page's words, its expiry the day it is where the browser is", async () => {
  vi.stubEnv("TZ", "America/Los_Angeles");
  await sentOne();
  // in UTC the 19th already; in Los Angeles the evening of the 18th
  await act(async () => sent.answer({ ...created, description: "ci", expires_at: "2026-10-19T04:00:00.000Z" }));
  const column = (name: string) => `${SETTINGS}.csv.${name}`;
  expect(ui.download.mock.calls).toEqual([
    [
      {
        [column("title")]: created.label,
        [column("description")]: "ci",
        [column("expiry")]: "Oct 18, 2026",
        [column("secret_key")]: SECRET,
      },
      expect.stringMatching(/^secret-key-\d+$/),
    ],
  ]);
});

it.each([
  ["a name", () => type(label(), created.label)],
  ["a switch turned on, and nothing typed", () => press(dialog()!.querySelector<HTMLElement>('[role="switch"]'))],
])("%s is held until the token is made, or the dialog closed", async (_what, put) => {
  await draw(<Page />);
  await open();
  expect(isHeld()).toBe(false);
  await put();
  expect(isHeld()).toBe(true);
  await press("cancel", dialog());
  expect(isHeld()).toBe(false);
});
it("what was sent is held no more, and what was refused is again", async () => {
  await sentOne();
  expect(isHeld()).toBe(false);
  await act(async () => sent.refuse(refusal(503, "server_busy")));
  await settle();
  expect([title(), isHeld()]).toEqual([FORM, true]);
});

it("closes by its buttons alone: Escape and the backdrop leave the form and the token, Close takes the token away", async () => {
  await draw(<Page />);
  await open();
  await escape();
  await backdropClick();
  expect([close.mock.calls.length, title()]).toEqual([0, FORM]);
  await press("cancel", dialog());
  expect([close.mock.calls.length, dialog()]).toEqual([1, null]);
  await sentOne();
  await answer();
  await escape();
  await backdropClick();
  expect([close.mock.calls.length, anywhere()]).toEqual([1, true]);
  await press("close", dialog());
  expect([close.mock.calls.length, dialog(), anywhere()]).toEqual([2, null, false]);
  expect(document.activeElement).toBe(find("button", "opener"));
});

it("opens again with an empty form and no token", async () => {
  await sentOne();
  await answer();
  await press("close", dialog());
  await act(async () => vi.advanceTimersByTimeAsync(1000));
  await open();
  expect([title(), label()!.value, anywhere()]).toEqual([FORM, "", false]);
  expect(dialog()!.querySelector('[role="switch"]')!.getAttribute("aria-checked")).toBe("false");
});

it("opens with an empty form and no token while what the last opening showed is still on its way out", async () => {
  await sentOne();
  await answer();
  leaving = [{ finished: new Promise(() => undefined) }];
  await press("close", dialog());
  expect(anywhere()).toBe(true);
  await open();
  await act(async () => vi.advanceTimersByTimeAsync(1000));
  expect([title(), label()!.value, anywhere()]).toEqual([FORM, "", false]);
});

it("takes the token away a moment after its dialog closes, though the closing never ends", async () => {
  await sentOne();
  await answer();
  leaving = [{ finished: new Promise(() => undefined) }];
  await press("close", dialog());
  expect(anywhere()).toBe(true);
  await act(async () => vi.advanceTimersByTimeAsync(300));
  expect(anywhere()).toBe(false);
});

it("draws and downloads no token of a create answered after its dialog was closed and opened again", async () => {
  await sentOne();
  // the page behind the dialog, which nobody reaches by hand, is left
  await press([...host.querySelectorAll("button")].find((one) => one.textContent === "away"));
  await open();
  await answer();
  expect([title(), label()!.value, anywhere(), ui.download.mock.calls]).toEqual([FORM, "", false, []]);
});

it("downloads no token of a create answered after its page was left, but says why nerve refused one", async () => {
  await sentOne();
  await draw(null);
  await answer();
  expect([ui.download.mock.calls, toasts]).toEqual([[], []]);
  sent = heldChange<ApiTokenCreated>();
  ui.create.mockClear();
  await sentOne();
  await draw(null);
  await act(async () => sent.refuse(refusal(409, "api_token.limit_reached")));
  expect(toasts).toHaveLength(1);
});

it.each(lateSettlingsAnswering(created))(
  "draws, downloads and says nothing of a create that $settles after another tab moved this one to another account",
  async ({ settle: settleIt }) => {
    await sentOne();
    switchAccount();
    await act(async () => settleIt(sent));
    await settle();
    expect([title(), anywhere(), ui.download.mock.calls, toasts]).toEqual([FORM, false, [], []]);
  }
);

it("says nerve's refusal, the form as it was; while the create is out nothing closes it nor sends a second", async () => {
  await sentOne();
  await submit();
  await escape();
  expect([ui.create.mock.calls.length, close.mock.calls.length, button("cancel", dialog()).disabled]).toEqual([
    1,
    0,
    true,
  ]);
  await act(async () => sent.refuse(refusal(422, "validation_failed", [{ field: "label", code: "too_long" }])));
  await settle();
  expect([title(), label()!.value, label()!.getAttribute("aria-invalid")]).toEqual([FORM, created.label, "true"]);
  expect([button("cancel", dialog()).disabled, toasts]).toEqual([false, []]);
  sent = heldChange<ApiTokenCreated>();
  await submit();
  await answer();
  expect(anywhere()).toBe(true);
});
