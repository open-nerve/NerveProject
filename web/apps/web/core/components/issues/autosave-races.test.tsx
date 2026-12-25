// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
// The autosave's races with the work item's other writes (M8 P5 spec §2.12; M7-M8-19.1, .2) and with the echo of its
// own, which nerve stores in its own writing: the hook drawn by the real details (the intake page's and the work
// item's), with the real stores, editor and per-work-item write queue (fake-body-images.tsx's FakeNerve), nerve's
// answers held and released in order.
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
vi.mock("@/hooks/store/use-app-theme", () => ({
  useAppTheme: () => ({ issueDetailSidebarCollapsed: true, toggleIssueDetailSidebar: () => {} }),
}));
vi.mock("@/hooks/use-platform-os", () => ({ usePlatformOS: () => ({ isMobile: false }) }));
vi.mock("@/hooks/use-window-size", () => ({ default: () => [1024, 768] }));
vi.mock("@/components/issues/issue-detail/description-versions", () => ({ IssueDescriptionVersions: () => null }));
vi.mock("@/components/issues/issue-detail/issue-identifier", () => ({ IssueIdentifier: () => null }));
vi.mock("@/components/issues/issue-detail/issue-activity", () => ({ IssueActivity: () => null }));
vi.mock("@/components/issues/issue-detail/reactions", () => ({ IssueReaction: () => null }));
vi.mock("@/components/issues/issue-detail/sidebar", () => ({ IssueDetailsSidebar: () => null }));
vi.mock("@/components/issues/issue-detail-widgets", () => ({ IssueDetailWidgets: () => null }));
vi.mock("@/components/issues/peek-overview/properties", () => ({ PeekOverviewProperties: () => null }));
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
/** Whether leaving the page now is held up by the unsaved-changes confirmation (useLeaveConfirmation). */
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
        "the body drawn again saves it once, as a migration"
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

/** Every PATCH of a description or a title so far, by what it saved. */
const saved = () =>
  tab.patches().map(({ body }) => {
    const change = body as { name?: string; description_html?: string };
    return change.name ?? change.description_html;
  });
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
// The first answer is drawn while both writes are out, so the base it makes waits for theirs, as any base does then
// (use-confirmed-autosave.tsx, judge); the edit back to it stays unsaved behind the second write, which would overwrite
// it (M8 P5 spec §2.12). The writes go one at a time (IssueWrites' queue): the second waits at the client.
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

/**
 * nerve's reads after a write (IssueDetailStore.refreshAfterChange), held until released: the store and the detail have
 * the write's answer already, the autosave only after these reads.
 */
function heldFollowUps() {
  const held: Call[] = [];
  const respond = tab.nerve.respond!;
  tab.nerve.respond = (call) =>
    call.method === "GET" && call.path.endsWith("/comments") ? void held.push(call) : respond(call);
  return async () => {
    expect(held.length, "a follow-up read held").toBeGreaterThan(0);
    tab.nerve.respond = respond;
    await act(async () => held.splice(0).forEach(respond));
  };
}
const typing = {
  title: {
    type: (typed: string) => tab.typeTitle(tab.titleField()!.value + typed),
    shown: () => tab.titleField()!.value,
    caret: () => tab.titleField()!.selectionStart,
    placeCaret: async (at: number) => tab.titleField()!.setSelectionRange(at, at),
    stored: () => tab.canonical().name,
    start: "Don't stop ",
    storedStart: "Don't stop",
  },
  description: {
    type: (typed: string) => tab.typeBody(typed),
    shown: () => tab.editor()!.textContent!,
    caret: () => tab.bodyCaret(),
    placeCaret: (at: number) => tab.placeBodyCaret(at),
    stored: () => tab.canonical().description_html,
    start: `Don't say "stop" `,
    storedStart: `Don&#39;t say &#34;stop&#34; `,
  },
};
/** The field, emptied, of the detail as host draws it. */
async function emptied(host: "detail" | "peek" | "intake", kind: "title" | "description") {
  tab.control.rewrites = true;
  if (host === "intake") await tab.toIntake();
  await tab.render(host);
  if (kind === "title") await tab.typeTitle("");
  else await tab.replaceBody('<p class="editor-paragraph-block" data-id="race"></p>');
  return typing[kind];
}
const fields = (["detail", "peek", "intake"] as const).flatMap((host) =>
  (["title", "description"] as const).map((kind) => [host, kind] as const)
);
// nerve stores a write in its own writing (fake-body-images.tsx, asNerveStores), so the base its answer draws is not the
// input that was sent. Only the answer tells it from another writer's change.
it.each(fields)(
  "%s, %s: nerve's own writing of what was saved leaves the field and its caret as they are, and is no conflict",
  async (host, kind) => {
    const { type, shown, caret, placeCaret, stored, start, storedStart } = await emptied(host, kind);
    await type(start);
    await placeCaret(3);
    const release = heldFollowUps();
    await tab.debounce();
    expect(stored(), "nerve has stored it, in its own writing").toContain(storedStart);
    expect.soft(text(), "its echo, drawn before the write is confirmed").not.toContain("content_files.input");
    expect.soft([shown(), caret()], "the echo leaves what is shown").toEqual([start, 3]);
    await release();
    expect.soft([shown(), caret()], "so does the confirmation").toEqual([start, 3]);
    expect.soft(text(), "the write confirmed").not.toContain("content_files.input");
    expect.soft(saving(), "the header no longer says Saving").toBe(false);
    await tab.debounce();
    expect.soft(tab.patches(), "nothing is sent again").toHaveLength(1);
  }
);
it.each(fields)(
  "%s, %s: what is typed while a write is out is saved by the next one, though nerve stored the first in its own writing",
  async (host, kind) => {
    const { type, shown, stored, start } = await emptied(host, kind);
    const answer = heldWrites();
    const release = heldFollowUps();
    await type(start);
    await tab.debounce();
    await type("now");
    await answer(1);
    expect.soft(text(), "the echo, drawn while there is newer input").not.toContain("content_files.input");
    await type(", it's late");
    await release();
    expect.soft(shown()).toBe(`${start}now, it's late`);
    await tab.debounce();
    expect.soft(text(), "the first write confirmed").not.toContain("content_files.input");
    expect(tab.patches(), "the next debounce sends what was typed since").toHaveLength(2);
    expect(saved()[1]).toContain(`${start}now, it's late`);
    await answer(2);
    expect.soft([shown(), saving()]).toEqual([`${start}now, it's late`, false]);
    expect.soft(stored()).toContain("now, it");
    expect.soft(text(), "the second write confirmed").not.toContain("content_files.input");
  }
);
it.each(["title", "description"] as const)(
  "%s: another's change that comes after the write's echo is still a conflict with what is typed since",
  async (kind) => {
    const { type, shown, start } = typing[kind];
    const theirs = kind === "title" ? { name: "Theirs" } : { description_html: '<p data-id="race">Theirs</p>' };
    tab.control.rewrites = true;
    await tab.render("detail");
    await type(start);
    await tab.debounce();
    await type("mine");
    const accept = tab.control.patch;
    tab.control.patch = (call) => accept({ ...call, body: { ...(call.body as object), ...theirs } });
    // The answer to a change of another field is the whole work item, with what another writer made of it.
    await act(async () => tab.app.issue.issueDetail.updateIssue("ws", "A", tab.issue.id, { priority: "high" }));
    expect(text()).toContain("content_files.input.conflict");
    await tab.debounce();
    expect(tab.patches(), "the priority's alone was sent since").toHaveLength(2);
    expect(shown()).toContain(`${start}mine`);
  }
);
it.each(["title", "description"] as const)(
  "%s: what was typed just before the work item was archived is saved once it is restored, and the header says so",
  async (kind) => {
    const { type, start } = typing[kind];
    await tab.render("detail");
    await type(start);
    const archived = async (archived_at: string | null, updated_at: string) => {
      const { issues } = tab.app.issue;
      await act(async () =>
        issues.acceptRead({ ...tab.canonical(), archived_at, updated_at }, tab.app.issue.captureRead())
      );
    };
    await archived("2026-12-20T00:00:00Z", "2026-12-20T00:00:00Z");
    expect(tab.editor(), "read-only").toBeNull();
    await tab.debounce();
    expect(tab.patches()).toEqual([]);
    await archived(null, "2026-12-20T00:01:00Z");
    expect(saving()).toBe(true);
    await tab.debounce();
    await waitForPickerDOM(() => tab.patches().length === 1, "the input saved");
    expect(saved()[0]).toContain(start);
    expect([saving(), text().includes("content_files.input")]).toEqual([false, false]);
  }
);
/** The work item read again and withdrawn with its body, until the function returned lets nerve answer the reads. */
function heldCore() {
  const reads: Call[] = [];
  const { core } = tab.control;
  tab.control.core = (call) => void reads.push(call);
  return {
    withdrawn: () => waitForPickerDOM(() => reads.length > 0 && !tab.editor(), "the body withdrawn"),
    release: async () => {
      tab.control.core = core;
      await act(async () => reads.splice(0).forEach(core));
      await waitForPickerDOM(() => !!tab.editor(), "the body drawn again");
    },
  };
}
const wrote = `Don't stop`;
const expectSaved = async () => {
  expect.soft(tab.editor()!.textContent, "what the user wrote is shown").toBe(wrote);
  expect.soft(text(), "it is saved: neither preserved nor in conflict").not.toContain("content_files.input");
  expect.soft([saving(), leaveConfirmed()], "the header and leaving").toEqual([false, false]);
  await tab.debounce();
  expect.soft(tab.patches(), "it was sent once").toHaveLength(1);
};
it.each(["intake", "detail"] as const)(
  "%s: a body withdrawn with its write in the queue, and drawn again before nerve answers it, takes the answer for its own",
  async (kind) => {
    tab.control.rewrites = true;
    if (kind === "intake") await tab.toIntake();
    await tab.render(kind);
    let post: Call | undefined;
    const { comment } = tab.control;
    tab.control.comment = (call) => {
      post = call;
    };
    const sent = tab.app.issue.issueDetail.comment.createComment("ws", "A", tab.issue.id, {
      comment_html: "<p>On</p>",
    });
    await waitForPickerDOM(() => post !== undefined, "the comment at nerve");
    await tab.replaceBody(`<p class="editor-paragraph-block" data-id="race">${wrote}</p>`);
    await tab.debounce();
    expect(tab.patches(), "the description waits behind the comment").toHaveLength(0);
    const core = heldCore();
    await act(async () => comment(post!));
    await core.withdrawn();
    const answer = heldWrites();
    await core.release();
    await act(async () => void (await sent));
    await answer(1);
    await expectSaved();
  }
);
it.each(["intake", "detail"] as const)(
  "%s: a body withdrawn while nerve answers its write is drawn again as saved",
  async (kind) => {
    tab.control.rewrites = true;
    if (kind === "intake") await tab.toIntake();
    await tab.render(kind);
    const answer = heldWrites();
    await tab.replaceBody(`<p class="editor-paragraph-block" data-id="race">${wrote}</p>`);
    await tab.debounce();
    const core = heldCore();
    let read!: Promise<unknown>;
    await act(async () => {
      read = tab.app.issue.issues.refreshAuthoritative(tab.issue.id);
    });
    await core.withdrawn();
    await answer(1);
    await core.release();
    await act(async () => void (await read));
    await expectSaved();
  }
);
