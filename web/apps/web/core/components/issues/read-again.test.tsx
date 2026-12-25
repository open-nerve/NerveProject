// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
// The details of a work item while it is read again, as each change of its comments, links or files has it: in the
// actual page, peek and intake, with the real stores, editors and controls (fake-body-images.tsx), all that is shown
// stays, and stays in use; it is only said to be busy.
import { act } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { waitForPickerDOM } from "@/components/assets/fake-image-picker";
import { editorDOM } from "@/components/editor/fake-editor-dom";
import type { Call } from "@/lib/auth/fake-nerve";
import type { RootStore } from "@/store/root.store";
import { bodyImagesTab } from "./fake-body-images";
vi.mock("@/lib/auth/api-client", () => ({ tokenManager: { state: { loginId: "images" } }, publicClient: {} }));
vi.mock("@/lib/auth/use-session", () => ({ useSession: () => ({ status: "signed-in", loginId: "images" }) }));
vi.mock("@/lib/store-context", async () => ({
  StoreContext: (await import("react")).createContext<RootStore | undefined>(undefined),
}));
vi.mock("@nerve/i18n", () => import("@/lib/fake-i18n"));
vi.mock("@nerve/propel/toast", () => import("@/lib/fake-toast"));
vi.mock("@/components/editor/rich-text", () => import("@/components/editor/rich-text/editor-implementation"));
vi.mock("@/components/editor/lite-text", () => import("@/components/editor/lite-text/editor-implementation"));
vi.mock("@/hooks/use-platform-os", () => ({ usePlatformOS: () => ({ isMobile: false }) }));
vi.mock("@/hooks/use-window-size", () => ({ default: () => [1024, 768] }));

let tab: Awaited<ReturnType<typeof bodyImagesTab>>;
beforeEach(async () => {
  vi.useFakeTimers();
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  localStorage.clear();
  editorDOM();
  tab = await bodyImagesTab();
});
afterEach(async () => {
  await tab?.dispose();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

const KINDS = ["detail", "peek", "intake"] as const;
const settled = () => act(async () => void (await vi.advanceTimersByTimeAsync(400)));
async function open(kind: (typeof KINDS)[number]) {
  if (kind === "intake") await tab.toIntake();
  // The page's route reads the activities; the peek and the intake read them themselves.
  else await act(async () => void (await tab.app.issue.issueDetail.activity.fetchActivities("ws", "A", tab.issue.id)));
  await tab.render(kind);
  await waitForPickerDOM(() => !!document.getElementById(`comment-${tab.comment.id}`), "the comments");
  await settled();
}
/** nerve keeps the reads again of the work item from now on, until the function returned has it answer them. */
function heldReads() {
  const reads: Call[] = [];
  const { core } = tab.control;
  tab.control.core = (call) => void reads.push(call);
  return {
    out: () => waitForPickerDOM(() => reads.length > 0, "the work item, being read again"),
    release: async () => {
      tab.control.core = core;
      await act(async () => reads.splice(0).forEach(core));
      await settled();
    },
  };
}
/** What the body, which holds the title, says of itself. */
const busy = () => tab.titleField()?.closest("[aria-busy]")?.getAttribute("aria-busy");
/** The controls the user can use now, wherever they are drawn. */
const inUse = () =>
  [...document.querySelectorAll<HTMLElement>("a, button, input, textarea, [contenteditable='true']")].filter(
    (control) => !control.matches(":disabled, [inert] *")
  );

it.each(KINDS)("%s: is busy while the work item is read again, every control staying, in use", async (kind) => {
  await open(kind);
  const before = inUse();
  expect(before.length).toBeGreaterThan(20);
  expect(busy()).toBe("false");
  const { out, release } = heldReads();
  // As each write of what hangs on the work item has it read, once nerve has made the write.
  const read = tab.app.issue.issues.refreshAuthoritative(tab.issue.id, { afterWrite: true });
  await out();
  expect(busy()).toBe("true");
  const now = new Set(inUse());
  expect(before.filter((control) => !now.has(control)).map((control) => control.outerHTML)).toEqual([]);
  await release();
  await read;
  expect(busy()).toBe("false");
});
