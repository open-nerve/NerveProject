// @vitest-environment jsdom
/**
 * Copyright (c) 2026-present OpenNerve
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { observable, runInAction } from "mobx";
import { observer } from "mobx-react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { answerLeave, GuardedPage, keptInput, leaveQuestion, View } from "@/components/common/fake-held-input";
import type { Leaving } from "@/components/common/leave-guard";
import { track } from "@/lib/auth/fake-time";
import { toasts } from "@/lib/fake-toast";
import { useSignOut } from "./use-sign-out";

// How a page signs the caller out (M2 design 7.1), with a stand-in for the user's store, whose sign-out the test makes
// succeed or fail; its toasts are fake-toast.ts's, its texts their keys. In a workspace, what the page keeps goes with
// the session: the guard, the question and its dialog are real. The menus and the palette over real details:
// ../components/issues/leaving-session.test.tsx.

const user = vi.hoisted(() => ({ signOut: vi.fn<() => Promise<void>>() }));
const session = vi.hoisted(() => ({ state: { loginId: "mine" } }));
vi.mock("@/hooks/store/user", () => ({ useUser: () => user }));
vi.mock("@/lib/auth/api-client", () => ({ tokenManager: session }));
vi.mock("@nerve/propel/toast", () => import("@/lib/fake-toast"));
vi.mock("@nerve/i18n", () => import("@/lib/fake-i18n"));

let host: HTMLDivElement, root: Root;
let signOut: ReturnType<typeof useSignOut>;
function Page() {
  signOut = useSignOut();
  return <button type="button">sign out</button>;
}
const render = (page: ReactNode) => act(async () => root.render(page));
const pass = (ms: number) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)));
/** Presses the page's control, and tells what became of the sign-out it asked for: undefined while it goes on. */
async function press() {
  host.querySelector("button")!.focus();
  let result!: ReturnType<typeof track<boolean>>;
  await act(async () => {
    result = track(signOut());
  });
  return () => result.value;
}
const outs = () => user.signOut.mock.calls.length;

beforeEach(() => {
  vi.useFakeTimers();
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    }
  );
  vi.spyOn(Element.prototype, "getAnimations").mockReturnValue([]);
  user.signOut.mockReset().mockResolvedValue(undefined);
  session.state = { loginId: "mine" };
  toasts.length = 0;
  host = document.body.appendChild(document.createElement("div"));
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("useSignOut", () => {
  it("signs the caller out, and says nothing", async () => {
    await render(<Page />);
    const signedOut = await press();
    expect([signedOut(), outs(), toasts]).toEqual([true, 1, []]);
  });

  it("says so when nerve's logout fails, and does not reject: the session stays", async () => {
    user.signOut.mockRejectedValueOnce(new TypeError("offline"));
    await render(<Page />);
    const signedOut = await press();
    expect(signedOut()).toBe(false);
    expect(toasts).toEqual([
      { type: "error", title: "auth.sign_out.toast.error.title", message: "auth.sign_out.toast.error.message" },
    ]);
  });
});

type Kept = ReturnType<typeof keptInput>;
const set = (input: Kept, now: Partial<Kept>) => act(async () => runInAction(() => Object.assign(input, now)));
const onPeek = (leaving: Leaving) => leaving.kind === "peek";
describe("useSignOut, in a workspace whose page keeps input", () => {
  /** A page of two views, the second a peek: a sign-out ends both. */
  const open = (page: Kept, peek = keptInput()) =>
    render(
      <GuardedPage at="/ws">
        <Page />
        <View input={page} endsWith={() => true} />
        <View input={peek} endsWith={onPeek} />
      </GuardedPage>
    );

  it("signs out at once when nerve has it all", async () => {
    await open(keptInput());
    const signedOut = await press();
    expect([signedOut(), outs(), leaveQuestion()]).toEqual([true, 1, undefined]);
  });

  it.each(["the page", "the peek above it"])(
    "asks first about what only the user can save in %s: they stay, or let it go",
    async (where) => {
      const input = keptInput({ held: true });
      if (where === "the page") await open(input);
      else await open(keptInput(), input);
      const stayed = await press();
      expect([stayed(), outs(), leaveQuestion() === undefined]).toEqual([undefined, 0, false]);
      await answerLeave("common.cancel");
      expect([stayed(), outs(), leaveQuestion()]).toEqual([false, 0, undefined]);
      expect(document.activeElement).toBe(host.querySelector("button"));
      const signedOut = await press();
      await answerLeave("discard");
      expect([signedOut(), outs(), leaveQuestion()]).toEqual([true, 1, undefined]);
    }
  );

  it("waits for a save on its way, and asks nothing once nerve has it", async () => {
    const input = keptInput({ saving: true });
    await open(input);
    const signedOut = await press();
    await pass(5_000);
    expect([signedOut(), outs(), leaveQuestion()]).toEqual([undefined, 0, undefined]);
    await set(input, { saving: false });
    expect([signedOut(), outs(), leaveQuestion()]).toEqual([true, 1, undefined]);
  });

  it("asks about a save that nerve refuses", async () => {
    const input = keptInput({ saving: true });
    await open(input);
    const signedOut = await press();
    await set(input, { saving: false, held: true });
    expect([signedOut(), outs(), leaveQuestion() === undefined]).toEqual([undefined, 0, false]);
    await set(input, { held: false });
    expect([signedOut(), leaveQuestion() === undefined], "the user's to answer, whatever becomes of it").toEqual([
      undefined,
      false,
    ]);
    await answerLeave("discard");
    expect([signedOut(), outs()]).toEqual([true, 1]);
  });

  it("asks once about what the user alone can save, after the save on its way beside it", async () => {
    const input = keptInput({ held: true, saving: true });
    await open(input);
    const signedOut = await press();
    expect([outs(), leaveQuestion()]).toEqual([0, undefined]);
    await set(input, { saving: false });
    expect(leaveQuestion()).toBeDefined();
    await answerLeave("discard");
    expect([signedOut(), outs(), leaveQuestion()]).toEqual([true, 1, undefined]);
  });

  it("asks about a save that takes too long, until the user answers", async () => {
    const input = keptInput({ saving: true });
    await open(input);
    const stayed = await press();
    await pass(7_900);
    expect(leaveQuestion()).toBeUndefined();
    await pass(200);
    expect([stayed(), outs(), leaveQuestion() === undefined]).toEqual([undefined, 0, false]);
    await answerLeave("common.cancel");
    expect([stayed(), outs(), leaveQuestion()]).toEqual([false, 0, undefined]);
    const signedOut = await press();
    await pass(8_100);
    await set(input, { saving: false });
    await pass(400);
    expect([signedOut(), outs(), leaveQuestion() === undefined], "saved meanwhile").toEqual([undefined, 0, false]);
    await answerLeave("discard");
    expect([signedOut(), outs()]).toEqual([true, 1]);
  });

  it("waits for the last save of a view that has ended", async () => {
    const input = keptInput({ saving: true });
    const shown = observable.box(true);
    const Peek = observer(() => (shown.get() ? <View input={input} endsWith={onPeek} /> : null));
    await render(
      <GuardedPage at="/ws">
        <Page />
        <Peek />
      </GuardedPage>
    );
    await act(async () => runInAction(() => shown.set(false)));
    const signedOut = await press();
    expect([signedOut(), outs()]).toEqual([undefined, 0]);
    await set(input, { saving: false });
    expect([signedOut(), outs(), leaveQuestion()]).toEqual([true, 1, undefined]);
  });

  it("signs out once, however often it is asked to while it waits", async () => {
    const input = keptInput({ saving: true });
    await open(input);
    const [first, second] = [await press(), await press()];
    expect(second()).toBe(false);
    await set(input, { saving: false, held: true });
    expect(await press().then((third) => third()), "the question is open").toBe(false);
    await answerLeave("discard");
    expect([first(), outs(), leaveQuestion()]).toEqual([true, 1, undefined]);
  });

  it.each<[string, (input: Kept) => Promise<unknown>]>([
    ["nerve has after that", (input) => set(input, { saving: false })],
    ["nerve never answers", () => pass(8_100)],
  ])("is given up when the workspace is left while it waits for a save that %s", async (_how, settle) => {
    const input = keptInput({ saving: true });
    await open(input);
    const signedOut = await press();
    await render(null);
    expect(signedOut()).toBe(false);
    await settle(input);
    expect([outs(), leaveQuestion()]).toEqual([0, undefined]);
  });

  it("is given up when the workspace is left with the question open", async () => {
    await open(keptInput({ saving: true }));
    const signedOut = await press();
    await pass(8_100);
    expect([signedOut(), leaveQuestion() === undefined]).toEqual([undefined, false]);
    await render(null);
    expect([signedOut(), outs()]).toEqual([false, 0]);
  });

  it("leaves the session alone that another tab has changed to meanwhile", async () => {
    const input = keptInput({ saving: true });
    await open(input);
    const signedOut = await press();
    session.state = { loginId: "another's" };
    await set(input, { saving: false });
    expect([signedOut(), outs(), leaveQuestion()]).toEqual([false, 0, undefined]);
  });
});
