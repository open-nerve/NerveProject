// @vitest-environment jsdom
/**
 * Copyright (c) 2026-present OpenNerve
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { StoreContext } from "@/hooks/store/store-context";
import { signedIn, switchAccount } from "@/lib/auth/fake-tab";
import { FakeNerve, json, noContent, problem } from "@/lib/auth/fake-nerve";
import { toasts } from "@/lib/fake-toast";
import { RootStore } from "@/store/root.store";
import { SecurityProfileSettings } from "./security";

// The security page's change of the password (M2 design 7.3, M3 design 7.1): when its button takes a press, what is
// sent, and what the page shows of nerve's answer. The form, its fields and the account's store are real, over a fake
// nerve; the tab's session is fake-tab.ts's.

vi.mock("@/hooks/store/store-context", async () => ({
  StoreContext: (await import("react")).createContext<RootStore | undefined>(undefined),
}));
vi.mock("@/lib/auth/api-client", () => import("@/lib/auth/fake-tab"));
vi.mock("@nerve/i18n", () => import("@/lib/fake-i18n"));
vi.mock("@nerve/propel/toast", () => import("@/lib/fake-toast"));
// the page's other section, with reads of its own
vi.mock("@/components/api-token/token-list", () => ({ ApiTokenList: () => null }));

const [OLD, NEW] = ["0ld-Secret!", "N3w-Secret!"];
const SAME = "new_password_must_be_different_from_old_password";
const MISMATCH = "auth.common.password.errors.match";

let nerve: FakeNerve, app: RootStore, host: HTMLDivElement, root: Root;
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
beforeEach(async () => {
  vi.useFakeTimers();
  signedIn();
  toasts.length = 0;
  nerve = new FakeNerve();
  app = new RootStore(nerve.client());
  host = document.body.appendChild(document.createElement("div"));
  root = createRoot(host);
  await act(async () =>
    root.render(
      <StoreContext.Provider value={app}>
        <SecurityProfileSettings />
      </StoreContext.Provider>
    )
  );
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  app.dispose();
  vi.useRealTimers();
});

type Name = "old_password" | "new_password" | "confirm_password";
const field = (name: Name) => host.querySelector<HTMLInputElement>(`#${name}`)!;
const passwords = () =>
  (["old_password", "new_password", "confirm_password"] as const).map((name) => field(name).value);
const button = () => host.querySelector<HTMLButtonElement>('button[type="submit"]')!;
const settle = () => act(async () => void (await vi.advanceTimersByTimeAsync(50)));

/** Types the password into the field, which has the focus while it is typed in and until another takes it. */
async function type(name: Name, password: string) {
  const input = field(name);
  await act(async () => input.focus());
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, password);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

/** Fills the form, and leaves its last field. */
async function filled(old: string, next: string, confirmed: string) {
  await type("old_password", old);
  await type("new_password", next);
  await type("confirm_password", confirmed);
  await act(async () => field("confirm_password").blur());
}

/** What a field says of its value to a screen reader: the messages that describe it, once it is invalid. */
function refused(name: Name) {
  const input = field(name);
  if (input.getAttribute("aria-invalid") !== "true") return undefined;
  const ids = (input.getAttribute("aria-describedby") ?? "").split(" ").filter(Boolean);
  return ids.map((id) => document.getElementById(id)?.textContent).join(" ");
}

/** Sends the change of the password: its one request. */
async function sent() {
  await filled(OLD, NEW, NEW);
  await act(async () => button().click());
  await settle();
  expect(nerve.calls.map(({ method, path }) => [method, path])).toEqual([["POST", "/api/v0/me/change-password"]]);
  return nerve.calls[0]!;
}

describe("the button that changes the password", () => {
  it.each([
    { when: "nothing is typed", typed: ["", "", ""] },
    { when: "the current password is missing", typed: ["", NEW, NEW] },
    { when: "the current password is all white space", typed: ["  ", NEW, NEW] },
    { when: "the new one is not typed again", typed: [OLD, NEW, ""] },
    { when: "the two do not match", typed: [OLD, NEW, "N3w-Secret?"], under: { confirm_password: MISMATCH } },
    { when: "the new one is too short", typed: [OLD, "N3w-S!", "N3w-S!"] },
    { when: "the new one is weak", typed: [OLD, "new-secret", "new-secret"] },
    { when: "the new one is the current one", typed: [NEW, NEW, NEW], under: { new_password: SAME } },
  ] as { when: string; typed: [string, string, string]; under?: Partial<Record<Name, string>> }[])(
    "takes no press while $when, and says so under the field where it can",
    async ({ typed, under = {} }) => {
      await filled(...typed);
      expect(button().disabled).toBe(true);
      expect({ new_password: refused("new_password"), confirm_password: refused("confirm_password") }).toEqual({
        new_password: undefined,
        confirm_password: undefined,
        ...under,
      });
      await act(async () => button().click());
      expect(nerve.calls).toEqual([]);
    }
  );

  it("takes one press, once the new password is strong, another than the current one, and typed twice", async () => {
    await filled(OLD, NEW, NEW);
    expect(button().disabled).toBe(false);
    await act(async () => button().click());
    // the change is out: a second press sends nothing
    await act(async () => button().click());
    await settle();
    expect(nerve.calls).toHaveLength(1);
  });
});

describe("the change of the password", () => {
  it("sends the passwords; once nerve has changed it, empties the form and says so", async () => {
    const call = await sent();
    expect(call.body).toEqual({ current_password: OLD, new_password: NEW });
    expect(passwords()).toEqual([OLD, NEW, NEW]);
    await act(async () => call.answer(noContent()));
    await settle();
    expect(passwords()).toEqual(["", "", ""]);
    expect(toasts.map(({ type: kind, message }) => [kind, message])).toEqual([
      ["success", "auth.common.password.toast.change_password.success.message"],
    ]);
  });

  it.each([
    {
      what: "the current password, wrong",
      answer: () => problem(403, "identity.current_password_incorrect"),
      under: "old_password",
      says: "errors.current_password_incorrect",
    },
    {
      what: "the new password",
      answer: () =>
        json(422, {
          status: 422,
          code: "validation_failed",
          title: "",
          errors: [{ field: "new_password", code: "weak_password", message: "" }],
        }),
      under: "new_password",
      says: "errors.field.weak_password",
    },
  ] as const)(
    "refused for $what, says so under that field, which takes the focus, and keeps what was typed",
    async ({ answer, under, says }) => {
      const call = await sent();
      await act(async () => call.answer(answer()));
      await settle();
      expect(refused(under)).toBe(says);
      expect(document.activeElement).toBe(field(under));
      expect([passwords(), toasts]).toEqual([[OLD, NEW, NEW], []]);
    }
  );

  it("refused for neither password, says so in a toast and keeps what was typed", async () => {
    const call = await sent();
    await act(async () => call.answer(problem(403, "forbidden")));
    await settle();
    expect(toasts.map((toast) => toast.type)).toEqual(["error"]);
    expect([refused("old_password"), refused("new_password"), passwords()]).toEqual([
      undefined,
      undefined,
      [OLD, NEW, NEW],
    ]);
  });

  it.each([
    { settles: "made", answer: noContent },
    { settles: "refused", answer: () => problem(403, "identity.current_password_incorrect") },
  ])(
    "says nothing, nor empties the form, once $settles after another tab moved this one to another account",
    async ({ answer }) => {
      const call = await sent();
      switchAccount();
      await act(async () => call.answer(answer()));
      await settle();
      expect([refused("old_password"), passwords(), toasts]).toEqual([undefined, [OLD, NEW, NEW], []]);
    }
  );
});
