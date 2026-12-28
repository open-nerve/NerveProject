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
import { waitForPickerDOM } from "@/components/assets/fake-image-picker";
import { json, problem, type Call } from "@/lib/auth/fake-nerve";
import { issueReactionOf } from "@/store/issue/fake-issues";
vi.mock("@/lib/auth/api-client", () => ({ tokenManager: { state: { loginId: "images" } }, publicClient: {} }));
vi.mock("@/lib/auth/use-session", () => ({ useSession: () => ({ status: "signed-in", loginId: "images" }) }));
vi.mock("@/hooks/store/store-context", async () => ({
  StoreContext: (await import("react")).createContext<RootStore | undefined>(undefined),
}));
vi.mock("@nerve/i18n", () => import("@/lib/fake-i18n"));
vi.mock("@nerve/propel/toast", () => import("@/lib/fake-toast"));
vi.mock("@/components/editor/rich-text/editor", () => import("@/components/editor/rich-text/editor-implementation"));
vi.mock("@/components/editor/lite-text", () => import("@/components/editor/lite-text/editor-implementation"));
vi.mock("@/hooks/use-platform-os", () => ({ usePlatformOS: () => ({ isMobile: false }) }));
vi.mock("@/hooks/use-window-size", () => ({ default: () => [1024, 768] }));
vi.mock("@/components/issues/issue-detail/description-versions", () => ({ IssueDescriptionVersions: () => null }));
vi.mock("@/components/issues/issue-detail/issue-identifier", () => ({ IssueIdentifier: () => null }));
vi.mock("@/components/issues/issue-detail/issue-activity", () => ({ IssueActivity: () => null }));
vi.mock("@/components/issues/issue-detail/reactions", () => ({ IssueReaction: () => null }));
vi.mock("@/components/issues/issue-detail/sidebar", () => ({ IssueDetailsSidebar: () => null }));
vi.mock("@/components/issues/issue-detail-widgets", () => ({ IssueDetailWidgets: () => null }));
vi.mock("@/components/issues/peek-overview/properties", () => ({ PeekOverviewProperties: () => null }));
vi.mock("@/components/intake/content/issue-properties", () => ({ IntakeIssueContentProperties: () => null }));
vi.mock("@/components/intake/content/widgets", () => ({ IntakeWidgets: () => null }));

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
/** The reads again of the work item, held from now on until nerve is to answer them, or not to give it. */
function heldCore() {
  const reads: Call[] = [];
  const { core } = tab.control;
  tab.control.core = (call) => void reads.push(call);
  const end = async (answer: (call: Call) => void) => {
    tab.control.core = core;
    await act(async () => reads.splice(0).forEach(answer));
  };
  return {
    out: () => waitForPickerDOM(() => reads.length > 0, "the work item, being read again"),
    release: () => end(core),
    refuse: () => end((call) => call.answer(problem(503, "server_busy"))),
  };
}
/** Writes of what hangs on the work item: each has the work item read again after it, in its turn of the queue. */
const beside = {
  comment: () =>
    tab.app.issue.issueDetail.comment.createComment("ws", "A", tab.issue.id, {
      comment_html: "<p>On</p>",
    }) as Promise<unknown>,
  reaction: () => {
    const reaction = issueReactionOf("reaction", tab.issue.id, tab.app.issue.currentUserId);
    const { respond } = tab.nerve;
    tab.nerve.respond = (call) =>
      call.method === "POST" && call.path.endsWith("/reactions") ? call.answer(json(201, reaction)) : respond!(call);
    return tab.app.issue.issueDetail.reaction.createReaction(
      "ws",
      "A",
      tab.issue.id,
      reaction.reaction
    ) as Promise<unknown>;
  },
};

it.each(["intake", "detail"] as const)(
  "%s: what the user typed just before a comment is saved after it, in a body that stays while the work item is read again",
  async (kind) => {
    if (kind === "intake") await tab.toIntake();
    await tab.render(kind);
    const field = tab.editor()!;
    await tab.paste("<p>Typed</p>");
    const core = heldCore();
    const sent = beside.comment();
    await core.out();
    await tab.debounce();
    expect([tab.editor(), tab.patches().length], "it waits behind the comment").toEqual([field, 0]);
    await core.release();
    await act(async () => void (await sent));
    await waitForPickerDOM(() => tab.patches().length === 1, "the description");
    expect(saved()[0]).toContain("Typed");
    await tab.debounce();
    expect([tab.editor(), saving(), text().includes("content_files.input")]).toEqual([field, false, false]);
    expect(tab.patches()).toHaveLength(1);
  }
);
it.each(["comment", "reaction"] as const)(
  "what the user typed in the peek is saved though he sends a %s and closes the peek at once, the work item being read again",
  async (what) => {
    await tab.render("peek");
    await tab.typeTitle("My title");
    await tab.typeBody("Typed ");
    const core = heldCore();
    const sent = beside[what]();
    await core.out();
    await act(async () => tab.app.issue.issueDetail.setPeekIssue(undefined));
    expect(tab.editor(), "closed").toBeNull();
    await core.release();
    await act(async () => void (await sent));
    await waitForPickerDOM(() => tab.patches().length === 2, "the title and the description");
    expect(saved()).toEqual(["My title", expect.stringContaining("Typed Original body")]);
    expect([tab.canonical().name, tab.canonical().description_html]).toEqual(saved());
  }
);
it.each(["intake", "detail"] as const)(
  "%s: what the user typed just before a read again that fails withdraws the body is kept, and offered back once it is drawn anew",
  async (kind) => {
    if (kind === "intake") await tab.toIntake();
    await tab.render(kind);
    await tab.paste("<p>Typed</p>");
    const redraw = await tab.withdraw();
    await redraw();
    expect(text()).toContain("content_files.input.preserved");
    expect(tab.editor()!.textContent).toContain("Typed");
    await tab.debounce();
    expect(tab.patches()).toHaveLength(0);
  }
);

it("a save whose turn comes once the work item could not be read again is said to have failed, and is offered again", async () => {
  await tab.render("detail");
  const core = heldCore();
  const sent = beside.comment();
  await core.out();
  await tab.typeTitle("Mine");
  await tab.debounce();
  expect([tab.patches().length, saving()], "it waits behind the comment").toEqual([0, true]);
  await core.refuse();
  await act(async () => void (await sent));
  expect([tab.titleField(), tab.patches().length], "the body is withdrawn").toEqual([null, 0]);
  await tab.click("common.retry");
  await waitForPickerDOM(() => !!tab.titleField(), "the body drawn anew");
  expect(tab.patches()).toHaveLength(0);
  expect(document.querySelector('[role="alert"]')?.textContent?.trim()).toBe("errors.unknown");
  expect([tab.titleField()!.value, text().includes("content_files.input.preserved")]).toEqual(["Mine", true]);
  await tab.click("content_files.input.save");
  await waitForPickerDOM(() => tab.patches().length === 1, "the title");
  expect(saved()).toEqual(["Mine"]);
});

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
    first: '<p class="editor-paragraph-block">first</p>',
    second: '<p class="editor-paragraph-block">second</p>',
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
  else await tab.replaceBody('<p class="editor-paragraph-block"></p>');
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
    const theirs = kind === "title" ? { name: "Theirs" } : { description_html: "<p>Theirs</p>" };
    tab.control.rewrites = true;
    await tab.render("detail");
    await type(start);
    await tab.debounce();
    await type("mine");
    const accept = tab.control.patch;
    tab.control.patch = (call) => accept({ ...call, body: { ...(call.body as object), ...theirs } });
    // The answer to a change of another field is the whole work item, with what another writer made of it.
    await act(async () => tab.app.issue.issueDetail.issue.updateIssue("ws", "A", tab.issue.id, { priority: "high" }));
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
const wrote = `Don't stop`;
const expectSaved = async () => {
  expect.soft(tab.editor()!.textContent, "what the user wrote is shown").toBe(wrote);
  expect.soft(text(), "it is saved: neither preserved nor in conflict").not.toContain("content_files.input");
  expect.soft([saving(), leaveConfirmed()], "the header and leaving").toEqual([false, false]);
  await tab.debounce();
  expect.soft(tab.patches(), "it was sent once").toHaveLength(1);
};
it.each(["intake", "detail"] as const)(
  "%s: a body whose write waits in the queue while the work item is read again takes the answer for its own",
  async (kind) => {
    tab.control.rewrites = true;
    if (kind === "intake") await tab.toIntake();
    await tab.render(kind);
    const editor = tab.editor();
    let post: Call | undefined;
    const { comment } = tab.control;
    tab.control.comment = (call) => {
      post = call;
    };
    const sent = tab.app.issue.issueDetail.comment.createComment("ws", "A", tab.issue.id, {
      comment_html: "<p>On</p>",
    });
    await waitForPickerDOM(() => post !== undefined, "the comment at nerve");
    await tab.replaceBody(`<p class="editor-paragraph-block">${wrote}</p>`);
    await tab.debounce();
    expect(tab.patches(), "the description waits behind the comment").toHaveLength(0);
    const core = heldCore();
    await act(async () => comment(post!));
    await core.out();
    const answer = heldWrites();
    await core.release();
    await act(async () => void (await sent));
    await answer(1);
    expect(tab.editor()).toBe(editor);
    await expectSaved();
  }
);
it.each(["intake", "detail"] as const)(
  "%s: a body withdrawn by a read that failed while nerve answers its write is drawn again as saved",
  async (kind) => {
    tab.control.rewrites = true;
    if (kind === "intake") await tab.toIntake();
    await tab.render(kind);
    const answer = heldWrites();
    await tab.replaceBody(`<p class="editor-paragraph-block">${wrote}</p>`);
    await tab.debounce();
    const redraw = await tab.withdraw();
    await answer(1);
    await redraw();
    await expectSaved();
  }
);
