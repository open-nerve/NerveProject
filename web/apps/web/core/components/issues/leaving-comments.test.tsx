// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
// Leaving a work item's detail with a comment half written, or an edit of one: only the user sends it, so it is asked
// about as a title that was refused is (leaving.test.tsx), and nothing is asked when there is none, or it has been sent.
// The real activity, composer and edit form in the real details (fake-leaving.tsx).
import { act, type ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { IssueCommentCreate } from "@nerve/api-client";
import { waitForPickerDOM } from "@/components/assets/fake-image-picker";
import { problem, type Call } from "@/lib/auth/fake-nerve";
import { imageFile } from "@/store/asset/fake-assets";
import type { RootStore } from "@/store/root.store";
import {
  at,
  BEFORE,
  closeTab,
  closings,
  discard,
  go,
  HERE,
  leavingTab,
  open,
  openPreview,
  peeked,
  previewed,
  question,
  readAgain,
  reloadAsks,
  settled,
  showSecond,
  stay,
  text,
  ways,
  type LeavingTab,
} from "./fake-leaving";
vi.mock("@/lib/auth/api-client", () => ({ tokenManager: { state: { loginId: "images" } }, publicClient: {} }));
vi.mock("@/lib/auth/use-session", () => ({ useSession: () => ({ status: "signed-in", loginId: "images" }) }));
vi.mock("@/lib/store-context", async () => ({
  StoreContext: (await import("react")).createContext<RootStore | undefined>(undefined),
}));
vi.mock("@nerve/i18n", () => import("@/lib/fake-i18n"));
vi.mock("@nerve/propel/toast", () => import("@/lib/fake-toast"));
vi.mock("@/lib/wrappers/authentication-wrapper", () => ({
  AuthenticationWrapper: ({ children }: { children: ReactNode }) => children,
}));
vi.mock("@/layouts/auth-layout/workspace-wrapper", () => ({
  WorkspaceAuthWrapper: ({ children }: { children: ReactNode }) => children,
}));
vi.mock("@/components/workspace/content-wrapper", () => ({
  WorkspaceContentWrapper: ({ children }: { children: ReactNode }) => children,
}));
vi.mock("@/components/common/modal/global", () => ({ GlobalModals: () => null }));
vi.mock("@/components/editor/rich-text", () => import("@/components/editor/rich-text/editor-implementation"));
vi.mock("@/components/editor/lite-text", () => import("@/components/editor/lite-text/editor-implementation"));
vi.mock("@/components/assets/profile-image", () => ({ ProfileAvatar: () => null }));
vi.mock("@/hooks/use-platform-os", () => ({ usePlatformOS: () => ({ isMobile: false }) }));
vi.mock("@/hooks/use-window-size", () => ({ default: () => [1024, 768] }));
vi.mock("@/components/issues/issue-detail/description-versions", () => ({ IssueDescriptionVersions: () => null }));
vi.mock("@/components/issues/issue-detail/issue-identifier", () => ({ IssueIdentifier: () => null }));
vi.mock("@/components/issues/issue-detail/reactions", () => ({ IssueReaction: () => null }));
vi.mock("@/components/issues/issue-detail/sidebar", () => ({ IssueDetailsSidebar: () => null }));
vi.mock("@/components/issues/issue-detail-widgets", () => ({ IssueDetailWidgets: () => null }));
vi.mock("@/components/issues/peek-overview/properties", () => ({ PeekOverviewProperties: () => null }));
vi.mock("@/components/inbox/content/issue-properties", () => ({ InboxIssueContentProperties: () => null }));
vi.mock("@/components/inbox/content/widgets", () => ({ IntakeWidgets: () => null }));

let tab: LeavingTab;
beforeEach(async () => {
  vi.useFakeTimers();
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  localStorage.clear();
  tab = await leavingTab();
  // The page's route reads the activities; the peek and the intake read them themselves.
  await act(async () => void (await tab.app.issue.issueDetail.activity.fetchActivities("ws", "A", tab.issue.id)));
});
afterEach(async () => {
  await closeTab();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

type Transaction = { insertText(text: string): Transaction; delete(from: number, to: number): Transaction };
type Field = HTMLElement & {
  editor: {
    state: { tr: Transaction; doc: { content: { size: number } }; selection: { from: number } };
    view: { dispatch(tr: Transaction): void };
  };
};
const writable = '.tiptap[contenteditable="true"]';
const form = () => document.querySelector<HTMLElement>('form[aria-label="issue.comments.placeholder"]');
const composer = () => form()?.querySelector<Field>(writable) ?? null;
const card = () => document.getElementById(`comment-${tab.comment.id}`);
const editing = () => card()?.querySelector<Field>(writable) ?? null;
const shown = () => waitForPickerDOM(() => !!composer() && !!card()?.querySelector(".tiptap"), "the comments");
const type = (field: Field, words: string) =>
  act(async () => {
    field.focus();
    field.editor.view.dispatch(field.editor.state.tr.insertText(words));
  });
/** The user deletes the last characters before the caret. */
const erase = (field: Field, count: number) =>
  act(async () => {
    const { from } = field.editor.state.selection;
    field.editor.view.dispatch(field.editor.state.tr.delete(from - count, from));
  });
const enter = (field: Field) =>
  act(async () => field.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true })));
const sent = () =>
  tab.nerve.calls
    .filter((call) => ["POST", "PATCH"].includes(call.method) && call.path.includes("comments"))
    .map((call) => (call.body as IssueCommentCreate).comment_html.replace(/<[^>]+>/g, ""));
/** Chooses Edit in the comment's menu. */
async function edit() {
  await act(async () => card()!.querySelector<HTMLButtonElement>('button[aria-haspopup="menu"]')!.click());
  await waitForPickerDOM(() => !!document.querySelector('[role="menuitem"]'), "the comment's menu");
  const items = [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')];
  await act(async () => items.find(({ textContent }) => textContent === "common.actions.edit")!.click());
  await waitForPickerDOM(() => !!editing(), "the edit form");
}
/** nerve keeps what is sent to it from now on, to answer when the test does. */
const heldAnswers = () => {
  const held: Call[] = [];
  const answer = tab.control.comment;
  tab.control.comment = (call) => void held.push(call);
  return { held, answer: (call: Call) => act(async () => answer(call)) };
};
const asked = () => question() !== undefined;

describe.each(["detail", "peek", "intake"] as const)("leaving the page of the %s", (kind) => {
  it.each(ways)("by %s asks first about a comment half written", async (_how, leave, to) => {
    await open(kind);
    await shown();
    await type(composer()!, "Mine");
    expect(reloadAsks(), "the browser, before a reload").toBe(true);
    await leave();
    expect([asked(), at()]).toEqual([true, HERE]);
    await stay();
    expect([asked(), at(), composer()!.textContent]).toEqual([false, HERE, "Mine"]);
    expect(document.activeElement).toBe(composer());
    await leave();
    await discard();
    expect([asked(), at(), sent()]).toEqual([false, to, []]);
  });

  it("asks nothing about blanks, or a comment erased again", async () => {
    await open(kind);
    await shown();
    await type(composer()!, "   ");
    expect(reloadAsks(), "blanks").toBe(false);
    await type(composer()!, "Mine");
    expect(reloadAsks(), "words").toBe(true);
    await erase(composer()!, 7);
    expect(composer()!.textContent).toBe("");
    await go(-1);
    expect([asked(), at()]).toEqual([false, BEFORE]);
  });

  it("asks nothing once the comment is sent, though nerve has yet to answer", async () => {
    await open(kind);
    await shown();
    const { held, answer } = heldAnswers();
    await type(composer()!, "Mine");
    await enter(composer()!);
    await settled();
    expect(held).toHaveLength(1);
    expect(reloadAsks(), "a reload may cut it off").toBe(true);
    await go(-1);
    expect([asked(), at()]).toEqual([false, BEFORE]);
    await answer(held[0]!);
    expect(sent()).toEqual(["Mine"]);
  });

  it("asks nothing after a comment that nerve has, and again about the next one", async () => {
    await open(kind);
    await shown();
    const before = composer();
    await type(composer()!, "First");
    await enter(composer()!);
    await waitForPickerDOM(() => !!composer() && composer() !== before, "the body, read again");
    await settled();
    expect([sent(), reloadAsks()]).toEqual([["First"], false]);
    await type(composer()!, "Second");
    await go(-1);
    expect([asked(), at()]).toEqual([true, HERE]);
    await stay();
    await erase(composer()!, 6);
    await go(-1);
    expect([asked(), at()]).toEqual([false, BEFORE]);
  });

  it.each([
    ["refused", (call: Call) => call.answer(problem(422, "validation_failed"))],
    ["not answered for good", (call: Call) => call.fail()],
  ])("asks about a comment that was %s: its words are still the user's", async (_how, fail) => {
    await open(kind);
    await shown();
    tab.control.comment = fail;
    await type(composer()!, "Mine");
    await enter(composer()!);
    await settled();
    await go(-1);
    expect([asked(), at(), sent()]).toEqual([true, HERE, ["Mine"]]);
    await stay();
    expect(composer()!.textContent).toBe("Mine");
  });

  it("asks about an edit of a comment once the user has changed it, and no more once it is cancelled", async () => {
    await open(kind);
    await shown();
    await edit();
    await settled();
    expect(reloadAsks(), "the edit, untouched").toBe(false);
    await type(editing()!, "Mine ");
    await go(-1);
    expect([asked(), at()]).toEqual([true, HERE]);
    await stay();
    expect(editing()!.textContent).toContain("Mine ");
    await tab.click("common.cancel", card()!);
    await settled();
    await go(-1);
    expect([asked(), at(), sent()]).toEqual([false, BEFORE, []]);
  });

  it("asks nothing about an edit that is sent", async () => {
    await open(kind);
    await shown();
    await edit();
    await type(editing()!, "Mine ");
    await enter(editing()!);
    await waitForPickerDOM(() => !!card() && !editing(), "the comment as nerve has it");
    await settled();
    await go(-1);
    expect([asked(), at(), sent().length]).toEqual([false, BEFORE, 1]);
  });

  it("asks while the body is withdrawn, and once it is drawn anew with the comment in it", async () => {
    await open(kind);
    await shown();
    await type(composer()!, "Mine");
    const answer = tab.control.core;
    const reads: Call[] = [];
    tab.control.core = (call) => void reads.push(call);
    await act(async () => void tab.app.issue.issues.refreshAuthoritative(tab.issue.id).catch(() => undefined));
    await settled();
    expect(composer(), "withdrawn").toBeNull();
    await go(-1);
    expect([asked(), at()]).toEqual([true, HERE]);
    await stay();
    tab.control.core = answer;
    await act(async () => reads.forEach(answer));
    await shown();
    await go(-1);
    expect([asked(), composer()!.textContent]).toEqual([true, "Mine"]);
  });
});

describe("a comment sent just before its body was withdrawn", () => {
  const sendAndRedraw = async (field: () => Field | null) => {
    const { held, answer } = heldAnswers();
    await enter(field()!);
    await settled();
    expect(held).toHaveLength(1);
    const before = field();
    await readAgain();
    await waitForPickerDOM(() => !!field() && field() !== before, "the body drawn anew");
    return () => answer(held[0]!);
  };
  it("is sent all the same once nerve has it: nothing is asked, and the composer is empty", async () => {
    await open("detail");
    await shown();
    await type(composer()!, "Mine");
    const answer = await sendAndRedraw(composer);
    await answer();
    await settled();
    await shown();
    expect([composer()!.textContent, text().includes("content_files.comment.unknown")]).toEqual(["", false]);
    await go(-1);
    expect([asked(), at(), sent()]).toEqual([false, BEFORE, ["Mine"]]);
  });
  it("leaves the user what was written on since", async () => {
    await open("detail");
    await shown();
    await type(composer()!, "Mine");
    const answer = await sendAndRedraw(composer);
    await type(composer()!, "More ");
    await answer();
    await settled();
    await shown();
    expect(composer()!.textContent).toContain("More ");
    await go(-1);
    expect([asked(), at()]).toEqual([true, HERE]);
  });
  it("ends an edit too", async () => {
    await open("detail");
    await shown();
    await edit();
    await type(editing()!, "Mine ");
    const answer = await sendAndRedraw(editing);
    await answer();
    await settled();
    await shown();
    expect([editing(), card()!.textContent!.includes("Mine Original comment")]).toEqual([null, true]);
    await go(-1);
    expect([asked(), at()]).toEqual([false, BEFORE]);
  });
  it("does not end the edit begun since, in place of the one that was sent", async () => {
    await open("detail");
    await shown();
    await edit();
    await type(editing()!, "Mine ");
    const answer = await sendAndRedraw(editing);
    await tab.click("common.cancel", card()!);
    await edit();
    await type(editing()!, "Another ");
    await answer();
    await settled();
    await shown();
    expect(editing()?.textContent).toContain("Another ");
    await go(-1);
    expect([asked(), at()]).toEqual([true, HERE]);
  });
});

describe("the files of a comment that has no words", () => {
  const file = new File(["body"], "notes.txt", { type: "text/plain" });
  const arrive = (index = 0) => act(async () => tab.puts[index]!.answer(new Response(null, { status: 200 })));
  const attach = async () => {
    await tab.select([file], form()!);
    await tab.click("content_files.upload", form()!);
    await waitForPickerDOM(() => tab.puts.length === 1, "the file's PUT");
  };
  const paste = async () => {
    await tab.paste(undefined, [imageFile()], composer());
    await waitForPickerDOM(() => tab.puts.length === 1, "the image's PUT");
  };
  beforeEach(async () => {
    await open("detail");
    await shown();
  });

  it("an image on its way, and then in the comment, is asked about, the question open meanwhile", async () => {
    await paste();
    await go(-1);
    expect([asked(), at()]).toEqual([true, HERE]);
    await arrive();
    await waitForPickerDOM(() => !!form()!.querySelector("img.image-component"), "the image");
    await settled();
    expect(asked(), "the question stays as the image comes").toBe(true);
    await stay();
    await go(-1);
    await discard();
    expect([at(), sent()]).toEqual([BEFORE, []]);
  });
  it("an image that failed, or was cancelled, is none: it keeps the comment from being sent", async () => {
    await paste();
    await act(async () => tab.puts[0]!.fail());
    await waitForPickerDOM(() => !!form()!.querySelector('.image-upload-component [role="alert"]'), "the failure");
    await settled();
    expect(reloadAsks()).toBe(false);
    const { respond } = tab.nerve;
    tab.nerve.respond = (call) => (call.path.endsWith("/complete") ? undefined : respond?.(call));
    const press = (label: string) =>
      act(async () => [...form()!.querySelectorAll("button")].find((one) => one.textContent === label)!.click());
    await press("content_files.image.retry");
    expect(reloadAsks(), "tried again").toBe(true);
    await press("content_files.image.cancel");
    await settled();
    await go(-1);
    expect([asked(), at()]).toEqual([false, BEFORE]);
  });
  it("an attachment is asked about on its way and once it is ready, but neither only chosen nor removed", async () => {
    await tab.select([file], form()!);
    expect(reloadAsks(), "only chosen").toBe(false);
    await attach();
    await go(-1);
    expect([asked(), at()]).toEqual([true, HERE]);
    await arrive();
    await waitForPickerDOM(() => text().includes("notes.txt") && !!removal(), "the file, ready");
    await settled();
    expect(asked(), "the question stays as the file comes").toBe(true);
    await stay();
    await act(async () => removal()!.click());
    await settled();
    await go(-1);
    expect([asked(), at()]).toEqual([false, BEFORE]);
  });
  const removal = () => form()!.querySelector<HTMLButtonElement>('button[aria-label="content_files.remove notes.txt"]');
  it("an attachment that failed is none", async () => {
    await attach();
    await act(async () => tab.puts[0]!.fail());
    await settled();
    await go(-1);
    expect([asked(), at()]).toEqual([false, BEFORE]);
  });
});

it("asks about a comment that the work item, archived meanwhile, no longer shows", async () => {
  await open("detail");
  await shown();
  await type(composer()!, "Mine");
  const archived = { ...tab.canonical(), archived_at: "2026-11-30", updated_at: new Date().toISOString() };
  await act(async () => tab.app.issue.issues.acceptRead(archived, tab.app.issue.captureRead()));
  await settled();
  expect(composer()).toBeNull();
  await go(-1);
  expect([asked(), at()]).toEqual([true, HERE]);
});

it("asks nothing about an edit whose comment is deleted elsewhere", async () => {
  await open("detail");
  await shown();
  await edit();
  await type(editing()!, "Mine ");
  await go(-1);
  await stay();
  const { respond } = tab.nerve;
  tab.nerve.respond = undefined;
  await act(async () => void (await tab.readComments([])));
  tab.nerve.respond = respond;
  expect(card()).toBeNull();
  await go(-1);
  expect([asked(), at()]).toEqual([false, BEFORE]);
});

describe.each(Object.entries(closings))("closing the peek by %s", (_how, close) => {
  it("asks first about a comment half written", async () => {
    await open("peek");
    await shown();
    await type(composer()!, "Mine");
    await close();
    expect([asked(), peeked()]).toEqual([true, true]);
    await stay();
    expect([peeked(), composer()!.textContent]).toEqual([true, "Mine"]);
    await close();
    await discard();
    expect([asked(), peeked(), sent()]).toEqual([false, false, []]);
  });
  it("asks nothing with nothing written", async () => {
    await open("peek");
    await shown();
    await close();
    expect([asked(), peeked()]).toEqual([false, false]);
  });
});

it.each(["peek", "intake"] as const)(
  "showing another notification asks first about a comment half written in the %s the first one previews",
  async (kind) => {
    await openPreview(kind);
    await shown();
    await type(composer()!, "Mine");
    await showSecond();
    expect([asked(), previewed()]).toEqual([true, "n-first"]);
    await stay();
    expect(composer()!.textContent).toBe("Mine");
    await showSecond();
    await discard();
    expect([asked(), previewed(), sent()]).toEqual([false, "n-second", []]);
  }
);

it("selecting another work item of the intake asks first about a comment half written", async () => {
  await open("intake", "?inboxIssueId=one");
  await shown();
  await type(composer()!, "Mine");
  await go(`${HERE}?inboxIssueId=two`);
  expect([asked(), at()]).toEqual([true, `${HERE}?inboxIssueId=one`]);
});
