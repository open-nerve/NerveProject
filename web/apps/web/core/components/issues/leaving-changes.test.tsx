// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
// The changes of a work item's properties go to nerve one at a time. While one of them is on its way, or waits for its
// turn, the user may go wherever he likes in the app: they go on. The end of the page or of the session would lose them:
// the browser asks before the tab is closed, and signing out waits for them. The details, their labels, the layouts and
// their menu are real (fake-leaving.tsx); which changes count: ../../store/issue/unanswered-changes.test.ts.
import { act, type ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { waitForPickerDOM } from "@/components/assets/fake-image-picker";
import { UserMenuRoot } from "@/components/workspace/sidebar/user-menu-root";
import { json, problem, type Call } from "@/lib/auth/fake-nerve";
import { toasts } from "@/lib/fake-toast";
import { labelOf } from "@/store/project/fake-projects";
import type { RootStore } from "@/store/root.store";
import {
  ACCOUNT,
  asked,
  at,
  closeTab,
  closings,
  discard,
  go,
  heldTexts,
  leavingTab,
  NEXT,
  open,
  reloadAsks,
  settled,
  stay,
  type LeavingTab,
} from "./fake-leaving";
const session = vi.hoisted(() => ({ signOut: vi.fn<() => Promise<void>>(), state: { loginId: "images" } }));
vi.mock("@/lib/auth/api-client", () => ({ tokenManager: session, publicClient: {} }));
vi.mock("@/lib/auth/use-session", () => ({ useSession: () => ({ status: "signed-in", loginId: "images" }) }));
vi.mock("@/lib/store-context", async () => ({
  StoreContext: (await import("react")).createContext<RootStore | undefined>(undefined),
}));
vi.mock("@nerve/i18n", () => import("@/lib/fake-i18n"));
vi.mock("@nerve/propel/toast", () => import("@/lib/fake-toast"));
vi.mock("@/lib/wrappers/authentication-wrapper", () => ({
  AuthenticationWrapper: ({ children }: { children: ReactNode }) => children,
}));
vi.mock("@/layouts/auth-layout/use-workspace-fetch", () => ({
  useWorkspaceFetch: (slug: string) => (slug === "ws" ? { kind: "ready" } : { kind: "not-found", hasWorkspaces: true }),
}));
vi.mock("@/components/navigation/top-navigation-root", () => ({ TopNavigationRoot: () => <UserMenuRoot /> }));
vi.mock("@/components/common/modal/global", () => ({ GlobalModals: () => null }));
vi.mock("@/components/editor/rich-text", () => import("@/components/editor/rich-text/editor-implementation"));
vi.mock("@/components/editor/lite-text", () => import("@/components/editor/lite-text/editor-implementation"));
vi.mock("@/components/assets/profile-image", () => ({ ProfileAvatar: () => null, ProfileImage: () => null }));
vi.mock("@/hooks/use-platform-os", () => ({ usePlatformOS: () => ({ isMobile: false }) }));
vi.mock("@/hooks/use-window-size", () => ({ default: () => [1024, 768] }));

let tab: LeavingTab;
beforeEach(async () => {
  vi.useFakeTimers();
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  localStorage.clear();
  session.signOut.mockReset().mockResolvedValue(undefined);
  toasts.length = 0;
  tab = await leavingTab();
});
afterEach(async () => {
  await closeTab();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

const NAMES = ["Bug", "UI", "Docs"];
const outs = () => session.signOut.mock.calls.length;
const pass = (ms: number) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)));
/** The user takes the three labels of the work item off in a row: one is on its way, and two wait for their turn. */
async function takeOff(kind: "detail" | "peek" = "detail") {
  const labels = NAMES.map((name, index) => labelOf(tab.project, name, index + 1));
  const ids = labels.map(({ id }) => id);
  const { respond } = tab.nerve;
  tab.nerve.respond = (call) =>
    call.path.endsWith("/labels") ? call.answer(json(200, { data: labels })) : respond!(call);
  await act(async () => void (await tab.app.label.fetchProjectLabels("A")));
  tab.control.core = (call) => call.answer(json(200, { ...tab.canonical(), label_ids: ids }));
  await act(async () => void (await tab.app.issue.issues.refreshAuthoritative(tab.issue.id)));
  await open(kind);
  await settled();
  const { held, answer } = heldTexts();
  for (const name of NAMES) {
    // oxlint-disable-next-line no-await-in-loop -- one after the other, as the user presses them
    await act(async () => [...document.querySelectorAll("button")].find((one) => one.textContent === name)!.click());
  }
  await waitForPickerDOM(() => held.length === 1, "the first change");
  await settled();
  const [, ui, docs] = ids;
  const done = new Set<Call>();
  /** nerve settles those that are left, or so many of them, each in its turn. */
  const settle = async (by: (call: Call) => Promise<void>, count = Infinity) => {
    const from = held.findIndex((call) => !done.has(call));
    for (const index of [...NAMES.keys()].slice(from, from + count)) {
      // oxlint-disable-next-line no-await-in-loop -- each is sent once the one before is answered
      await waitForPickerDOM(() => held.length === index + 1, "the next change");
      done.add(held[index]!);
      // oxlint-disable-next-line no-await-in-loop
      await by(held[index]!);
    }
    await settled();
  };
  return {
    made: (count?: number) => settle(answer, count),
    refused: () => settle((call) => act(async () => call.answer(problem(503, "server_busy")))),
    sent: () => held.map(({ body }) => (body as { label_ids: string[] }).label_ids),
    bodies: [[ui, docs], [docs], []],
  };
}
const entry = () =>
  [...document.querySelectorAll("button")].find(
    (one) => (one.getAttribute("aria-label") ?? one.textContent) === "sign_out"
  );
/** Signs out where the user is: in a workspace by the menu, elsewhere by what the page has for it. */
async function signOut() {
  const menu = document.querySelector<HTMLButtonElement>('button[aria-haspopup="menu"]');
  if (menu) await act(async () => menu.click());
  await waitForPickerDOM(() => !!entry(), "the sign-out");
  await act(async () => entry()!.click());
  await settled();
}

describe("labels taken off in a row", () => {
  it("have the browser ask before the tab is closed, until nerve has the last of them", async () => {
    const { made } = await takeOff();
    expect(reloadAsks()).toBe(true);
    await made(1);
    expect(reloadAsks(), "with two of them yet to go").toBe(true);
    await made();
    expect(reloadAsks()).toBe(false);
  });

  it.each<["detail" | "peek", string, () => Promise<unknown>]>([
    ["detail", "goes to another page", () => go(NEXT)],
    ["peek", "closes their peek", () => closings["a press outside"]()],
  ])("%s: all go, and nothing is asked, as the user %s", async (kind, _what, leave) => {
    const { made, sent, bodies } = await takeOff(kind);
    await leave();
    expect([asked(), tab.titleField(), sent().length]).toEqual([false, null, 1]);
    expect(reloadAsks(), "closing the tab").toBe(true);
    await made();
    expect([asked(), sent(), reloadAsks()]).toEqual([false, bodies, false]);
  });

  it("are waited for by a sign-out, which says so and asks nothing", async () => {
    const { made, sent, bodies } = await takeOff();
    await signOut();
    await pass(200);
    expect([asked(), outs(), toasts]).toEqual([false, 0, [{ type: "loading", title: "auth.sign_out.toast.saving" }]]);
    await made();
    expect([asked(), outs(), toasts, sent()]).toEqual([false, 1, [], bodies]);
  });

  it.each([
    ["another page", NEXT],
    ["the account's settings", ACCOUNT],
    ["the page of a workspace that is not theirs", "/another/drafts"],
  ])("are waited for by a sign-out on %s too, and asked about by the browser", async (_where, there) => {
    const { made, sent, bodies } = await takeOff();
    await go(there);
    expect(reloadAsks()).toBe(true);
    await signOut();
    expect([at(), asked(), outs()]).toEqual([there, false, 0]);
    await made();
    expect([asked(), outs(), sent(), reloadAsks()]).toEqual([false, 1, bodies, false]);
  });

  it("are asked about once a sign-out has waited too long: they go on, or are let go", async () => {
    const { made, sent } = await takeOff();
    await signOut();
    await pass(8_100);
    expect([asked(), outs()]).toEqual([true, 0]);
    await stay();
    await made(1);
    expect([asked(), outs(), sent().length]).toEqual([false, 0, 2]);
    await signOut();
    await pass(8_100);
    await discard();
    expect([asked(), outs()]).toEqual([false, 1]);
  });

  it("keep nobody in once nerve has refused them: the sign-out goes on, and the toasts that name the work item stay", async () => {
    const { refused } = await takeOff();
    await signOut();
    expect(outs()).toBe(0);
    await refused();
    const said = { type: "error", title: "content_files.input.not_saved.change", message: "errors.server_busy" };
    expect([asked(), outs(), toasts]).toEqual([false, 1, NAMES.map(() => said)]);
  });
});
