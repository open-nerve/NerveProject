// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
// The autosave's two races with the work item's other writes (M8 P5 spec §2.12; M7-M8-19.1, .2): the hook drawn by
// the real details (the intake page's and the work item's), with the real stores, editor and per-work-item write
// queue (fake-body-images.tsx's FakeNerve), nerve's answers held and released in order.
import { act } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { RootStore } from "@/store/root.store";
import { bodyImagesTab } from "./fake-body-images";
import { contentAssetOf } from "@/store/asset/fake-assets";
import { waitForPickerDOM } from "@/components/assets/fake-image-picker";
import { json, type Call } from "@/lib/auth/fake-nerve";
vi.mock("@/lib/auth/api-client", () => ({ tokenManager: { state: { loginId: "images" } }, publicClient: {} }));
vi.mock("@/lib/auth/use-session", () => ({ useSession: () => ({ status: "signed-in", loginId: "images" }) }));
vi.mock("@/lib/store-context", async () => ({
  StoreContext: (await import("react")).createContext<RootStore | undefined>(undefined),
}));
vi.mock("@nerve/i18n", () => import("@/lib/fake-i18n"));
vi.mock("@nerve/propel/toast", () => import("@/lib/fake-toast"));
vi.mock("@/components/editor/rich-text", () => import("@/components/editor/rich-text/editor-implementation"));
vi.mock("@/components/editor/lite-text", () => import("@/components/editor/lite-text/editor-implementation"));
vi.mock("@/hooks/store/use-app-theme", () => ({ useAppTheme: () => ({ issueDetailSidebarCollapsed: true }) }));
vi.mock("@/hooks/use-platform-os", () => ({ usePlatformOS: () => ({ isMobile: false }) }));
vi.mock("@/hooks/use-window-size", () => ({ default: () => [1024, 768] }));
vi.mock("@/components/issues/issue-detail/description-versions", () => ({ IssueDescriptionVersions: () => null }));
vi.mock("@/components/issues/issue-detail/issue-identifier", () => ({ IssueIdentifier: () => null }));
vi.mock("@/components/issues/issue-detail/issue-activity", () => ({ IssueActivity: () => null }));
vi.mock("@/components/issues/issue-detail/reactions", () => ({ IssueReaction: () => null }));
vi.mock("@/components/issues/issue-detail/sidebar", () => ({ IssueDetailsSidebar: () => null }));
vi.mock("@/components/issues/issue-detail-widgets", () => ({ IssueDetailWidgets: () => null }));
vi.mock("@/components/inbox/content/issue-properties", () => ({ InboxIssueContentProperties: () => null }));
vi.mock("@/components/inbox/content/widgets", () => ({ IntakeWidgets: () => null }));

let tab: Awaited<ReturnType<typeof bodyImagesTab>>;
beforeEach(async () => {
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
  vi.stubGlobal(
    "ClipboardEvent",
    class extends Event {
      readonly clipboardData = null;
    }
  );
  vi.spyOn(Element.prototype, "getAnimations").mockReturnValue([]);
  const unlaidOut = document.createElement("div");
  // oxlint-disable-next-line no-extend-native -- declares what the test environment lacks; tests only
  Object.defineProperties(Range.prototype, {
    getClientRects: { configurable: true, value: () => unlaidOut.getClientRects() },
    getBoundingClientRect: { configurable: true, value: () => unlaidOut.getBoundingClientRect() },
  });
  tab = await bodyImagesTab();
});
afterEach(async () => {
  await tab?.dispose();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

const text = () => document.body.textContent ?? "";
/** Whether the header says Saving (NameDescriptionUpdateStatus, wherever the detail draws it). */
const saving = () => [...document.querySelectorAll("span")].some((span) => span.textContent === "saving");
/** Whether leaving the page now is held up by the unsaved-changes confirmation (useReloadConfirmations). */
const leaveConfirmed = () => {
  const leaving = new Event("beforeunload", { cancelable: true });
  window.dispatchEvent(leaving);
  return leaving.defaultPrevented;
};
const imageID = "33333333-3333-4333-8333-333333333333";
/** A stored body whose image has no block identity yet: the editor gives it one as it builds its view. */
async function storedImageWithoutIdentity(kind: "intake" | "detail") {
  if (kind === "intake") await tab.toIntake();
  tab.assets.set(imageID, { ...contentAssetOf(imageID, tab.hosts.issue, "description"), is_bound: true });
  await tab.setBody(`<p data-id="base">Original body</p><image-component src="${imageID}"></image-component>`);
  await tab.render(kind);
  await waitForPickerDOM(() => !!document.querySelector("img.image-component"), "stored image");
  await waitForPickerDOM(saving, "the migration waiting in the debounce");
}
/** A comment on the work item, whose write reads the work item again (afterWrite); that read is held. */
async function commentWithItsReadHeld() {
  let read: Call | undefined;
  tab.control.core = (call) => {
    read = call;
  };
  const sent = tab.app.issue.issueDetail.comment.createComment("ws", "A", tab.issue.id, { comment_html: "<p>On</p>" });
  await waitForPickerDOM(() => read !== undefined, "the comment's read of the work item");
  return async () => {
    tab.control.core = (call) => call.answer(json(200, tab.canonical()));
    await act(async () => {
      read!.answer(json(200, tab.canonical()));
      await sent;
    });
    await waitForPickerDOM(() => !!document.querySelector("img.image-component"), "the body drawn again");
  };
}

it.each(["intake", "detail"] as const)(
  "%s: the editor's own block-identity migration is not kept as input when a comment's read withdraws the body",
  async (kind) => {
    await storedImageWithoutIdentity(kind);
    const release = await commentWithItsReadHeld();
    expect(tab.editor(), "the body is withdrawn while the work item is read again").toBeNull();
    expect
      .soft(leaveConfirmed(), "the header's status is not left at Saving while the read is out: leaving is not held up")
      .toBe(false);
    await release();
    expect
      .soft(text(), "the body drawn again offers no preserved input")
      .not.toContain("content_files.input.preserved");
    await tab.debounce();
    expect
      .soft(
        tab.patches().map((call) => call.body),
        "the body drawn again migrates once more and saves that once, as a migration"
      )
      .toEqual([{ description_html: expect.stringContaining(`src="${imageID}"`), skip_activity: true }]);
    expect.soft(saving(), "the header does not stay at Saving").toBe(false);
    expect.soft(leaveConfirmed(), "afterwards leaving is not held up").toBe(false);
  }
);

it.each(["intake", "detail"] as const)(
  "%s: what the user typed in that window is still kept and offered back once the body is drawn again",
  async (kind) => {
    await storedImageWithoutIdentity(kind);
    await tab.paste("<p>Typed</p>");
    const release = await commentWithItsReadHeld();
    await release();
    expect(text()).toContain("content_files.input.preserved");
    expect(tab.editor()!.textContent).toContain("Typed");
    await tab.debounce();
    expect(tab.patches()).toHaveLength(0);
  }
);

/** The work item's writes, each held at nerve until released, in the order sent. */
function heldWrites() {
  const held: Call[] = [];
  const accept = tab.control.patch;
  tab.control.patch = (call) => void held.push(call);
  return async (n: number) => {
    expect(held.length, `write ${n} at nerve`).toBeGreaterThanOrEqual(n);
    await act(async () => accept(held[n - 1]!));
  };
}
const field = {
  title: {
    edit: (value: string) => tab.typeTitle(value),
    sent: (call: Call) => (call.body as { name: string }).name,
    shown: () => tab.titleField()!.value,
    stored: () => tab.canonical().name,
    first: "first",
    second: "second",
  },
  description: {
    edit: (value: string) => tab.replaceBody(value),
    sent: (call: Call) => (call.body as { description_html: string }).description_html,
    shown: () => tab.editor()!.textContent,
    stored: () => tab.canonical().description_html,
    first: '<p class="editor-paragraph-block" data-id="race">first</p>',
    second: '<p class="editor-paragraph-block" data-id="race">second</p>',
  },
};
// The first answer is drawn while the first write is still out: the store takes nerve's answer synchronously, React
// renders it in the microtask that schedules (SyncLane; inside act too, React 19), and the write reaches the autosave's
// send only after its follow-up reads. So the base the first answer makes is the echo of a write still out, never a
// conflict, and the edit back to it stays unsaved behind the second write (use-confirmed-autosave.tsx, the ordering
// invariant; M8 P5 spec §2.12). The writes go one at a time (IssueWrites' queue): the second waits at the client.
it.each(["title", "description"] as const)(
  "%s: an edit back to the first value while two writes are out is saved after both answers",
  async (kind) => {
    const { edit, sent, shown, stored, first, second } = field[kind];
    await tab.render("detail");
    const answer = heldWrites();
    await edit(first);
    await tab.debounce();
    await edit(second);
    await tab.debounce();
    await edit(first);
    await answer(1);
    expect
      .soft(text(), "the first answer, drawn while the second write is out, raises no conflict")
      .not.toContain("content_files.input.conflict");
    await answer(2);
    await tab.debounce();
    expect.soft(tab.patches().map(sent), "the edit back is sent after the second").toEqual([first, second, first]);
    await answer(3);
    expect.soft([stored(), shown()], "nerve stores and the field shows the edit back").toEqual([first, "first"]);
    expect.soft(text(), "no conflict at any answer").not.toContain("content_files.input.conflict");
  }
);
