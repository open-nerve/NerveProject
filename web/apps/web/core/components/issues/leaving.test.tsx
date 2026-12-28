// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
// Leaving a work item's detail with input of the user's that nothing will save any more (a save refused, input paused
// by a conflict or a withdrawn body, a description whose image is unfinished): it asks first, however the user leaves.
// The page is fake-leaving.tsx's. A comment half written: leaving-comments.test.tsx.
import { act, type ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { button, click, allNamed, settle } from "@/lib/fake-dom";
import { waitForPickerDOM } from "@/components/assets/fake-image-picker";
import { problem } from "@/lib/auth/fake-nerve";
import { imageFile } from "@/store/asset/fake-assets";
import {
  at,
  BEFORE,
  closeTab,
  closings,
  discard,
  go,
  HERE,
  leavingTab,
  NEXT,
  open,
  openPreview,
  peeked,
  previewed,
  question,
  redrawn,
  reloadAsks,
  showSecond,
  stay,
  text,
  ways,
  type LeavingTab,
} from "./fake-leaving";
import { openIssuePeek } from "./peek-overview/selection";
vi.mock("@/layouts/wrappers/authentication-wrapper", () => ({
  AuthenticationWrapper: ({ children }: { children: ReactNode }) => children,
}));
vi.mock("@/layouts/auth-layout/workspace-wrapper", () => ({
  WorkspaceAuthWrapper: ({ children }: { children: ReactNode }) => children,
}));
vi.mock("@/components/workspace/content-wrapper", () => ({
  WorkspaceContentWrapper: ({ children }: { children: ReactNode }) => children,
}));
vi.mock("@/components/modals/global", () => ({ GlobalModals: () => null }));
vi.mock("@/components/editor/rich-text/editor", () => import("@/components/editor/rich-text/editor-implementation"));
vi.mock("@/components/editor/lite-text", () => import("@/components/editor/lite-text/editor-implementation"));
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

let tab: LeavingTab;
beforeEach(async () => {
  vi.useFakeTimers();
  tab = await leavingTab();
});
afterEach(async () => {
  await closeTab();
});

/** The title typed and refused: it stays in its field, the failure beside it. */
async function refusedTitle() {
  tab.control.patch = (call) => call.answer(problem(500, "internal"));
  await tab.typeTitle("Mine");
  await tab.debounce();
  expect(document.querySelector('[role="alert"]'), "the refusal").not.toBeNull();
}

describe.each(Object.entries(closings))("closing the peek by %s", (how, close) => {
  it("asks first when a save was refused: the input stays, with the focus where it was, or goes once discarded", async () => {
    await open("peek");
    await act(async () => tab.titleField()!.focus());
    await refusedTitle();
    const event = await close();
    expect(question(), "the question").toBeDefined();
    expect(question()!.contains(document.activeElement), "the focus is in it").toBe(true);
    if (how === "Escape") expect(event!.defaultPrevented, "the question does not close on the same key").toBe(true);
    expect(peeked()).toBe(true);
    await stay();
    expect(question()).toBeUndefined();
    expect([peeked(), tab.titleField()!.value]).toEqual([true, "Mine"]);
    expect(document.activeElement).toBe(
      how === "the close button" ? button("common.close_peek_view") : tab.titleField()
    );
    await close();
    await discard();
    expect([question(), peeked(), tab.titleField()]).toEqual([undefined, false, null]);
    expect(tab.patches(), "nothing is sent again").toHaveLength(1);
  });

  it("asks nothing in the ordinary case, and the last edit is saved", async () => {
    await open("peek");
    await tab.typeTitle("Mine");
    await close();
    expect([question(), peeked()]).toEqual([undefined, false]);
    expect(tab.patches().map((call) => call.body)).toEqual([{ name: "Mine" }]);
  });
});

it("Escape closes the question alone, not the peek behind it", async () => {
  await open("peek");
  await act(async () => tab.titleField()!.focus());
  await refusedTitle();
  await closings.Escape();
  expect(question()).toBeDefined();
  await closings.Escape();
  expect([question(), peeked(), tab.titleField()!.value]).toEqual([undefined, true, "Mine"]);
  expect(document.activeElement).toBe(tab.titleField());
});
it("closing by the keyboard, once the input is let go, gives the focus back to what opened the peek", async () => {
  await open("peek");
  await act(async () => tab.app.issue.issueDetail.setPeekIssue(undefined));
  await settle(400);
  const selection = { workspaceSlug: "ws", projectId: "A", issueId: tab.issue.id };
  await act(async () => openIssuePeek(tab.app.issue.issueDetail, selection, button("outside")));
  await waitForPickerDOM(() => !!tab.titleField(), "the peek again");
  await refusedTitle();
  await closings.Escape();
  await discard();
  expect([peeked(), document.activeElement]).toEqual([false, button("outside")]);
});
it("peeking at another work item from the keyboard asks first too, the peek shown being replaced", async () => {
  await open("peek");
  await refusedTitle();
  await act(async () => {
    button("another").focus();
    button("another").click();
  });
  await settle(400);
  expect([question() === undefined, tab.app.issue.issueDetail.peekIssue?.issueId]).toEqual([false, tab.issue.id]);
  await stay();
  expect(document.activeElement).toBe(button("another"));
  await click("another");
  await settle(400);
  await discard();
  expect(tab.app.issue.issueDetail.peekIssue?.issueId).toBe("another");
});
it("a press inside the question is none outside the peek", async () => {
  await open("peek");
  await refusedTitle();
  await closings.Escape();
  const down = new MouseEvent("mousedown", { bubbles: true, cancelable: true });
  await act(async () => void question()!.querySelector("h3")!.dispatchEvent(down));
  await settle(400);
  expect([down.defaultPrevented, question() === undefined, peeked()]).toEqual([false, false, true]);
});
it("the peek's link to the work item's page is a navigation: it is asked about once, and then followed", async () => {
  await open("peek");
  await refusedTitle();
  const link = document.querySelector<HTMLAnchorElement>('a[aria-label="issue.open_in_full_screen"]')!;
  await act(async () => link.click());
  await settle(400);
  expect([question() === undefined, peeked(), at()]).toEqual([false, true, HERE]);
  await discard();
  expect([question(), at()]).toEqual([undefined, link.getAttribute("href")]);
});

describe("the peek turned full screen, which draws its body anew", () => {
  const fullScreen = async () => {
    const before = tab.titleField();
    await click("common.toggle_peek_view_layout");
    const option = [...document.querySelectorAll<HTMLElement>('[role="option"]')].find(
      ({ textContent }) => textContent === "common.full_screen"
    );
    await act(async () => option!.click());
    await waitForPickerDOM(() => !!tab.editor() && tab.titleField() !== before, "the body drawn anew");
  };

  /** The title typed just before, which the body sends as it ends; nerve has yet to answer. */
  const sentAsItEnded = async () => {
    const held: Parameters<LeavingTab["control"]["patch"]>[0][] = [];
    tab.control.patch = (call) => void held.push(call);
    await open("peek");
    await tab.typeTitle("Mine");
    await fullScreen();
    expect([held.map((call) => call.body), tab.titleField()!.value]).toEqual([[{ name: "Mine" }], "Mine"]);
    return held[0]!;
  };
  it("asks nothing while the last edit, sent as its body ended, is on its way", async () => {
    await sentAsItEnded();
    await closings.Escape();
    expect([question(), peeked()]).toEqual([undefined, false]);
  });
  it("asks once that edit is refused", async () => {
    const write = await sentAsItEnded();
    await act(async () => write.answer(problem(500, "internal")));
    await settle(400);
    await closings.Escape();
    expect([question() === undefined, peeked(), tab.titleField()!.value]).toEqual([false, true, "Mine"]);
  });
});

describe.each(["detail", "peek", "intake"] as const)("leaving the page of the %s", (kind) => {
  it.each(ways)("by %s asks first when a save was refused", async (_how, leave, to) => {
    await open(kind);
    await act(async () => tab.titleField()!.focus());
    await refusedTitle();
    await leave();
    expect([question() === undefined, at()]).toEqual([false, HERE]);
    expect(question()!.contains(document.activeElement), "the focus is in the question").toBe(true);
    await stay();
    expect([question(), at(), tab.titleField()!.value]).toEqual([undefined, HERE, "Mine"]);
    expect(document.activeElement).toBe(tab.titleField());
    await leave();
    await discard();
    expect([question(), at(), tab.titleField()]).toEqual([undefined, to, null]);
    expect(tab.patches(), "nothing is sent again").toHaveLength(1);
  });

  it.each(ways)("by %s asks nothing in the ordinary case, and the last edit is saved", async (_how, leave, to) => {
    await open(kind);
    await tab.typeBody("Mine ");
    await leave();
    expect([question(), at()]).toEqual([undefined, to]);
    expect(tab.patches().map((call) => call.body)).toEqual([
      { description_html: expect.stringContaining("Mine Original body") },
    ]);
  });

  it("asks when input waits after its body was withdrawn, though no save failed", async () => {
    await open(kind);
    await tab.typeBody("Mine ");
    await redrawn();
    expect(text()).toContain("content_files.input.preserved");
    if (kind === "detail") expect(text(), "its header, drawn anew, no longer knows").not.toContain("saving");
    expect(reloadAsks()).toBe(true);
    await go(-1);
    expect([question() === undefined, at()]).toEqual([false, HERE]);
    await stay();
    expect(tab.editor()!.textContent).toBe("Mine Original body");
    await click("content_files.input.save");
    await settle(400);
    expect(reloadAsks()).toBe(false);
    await go(-1);
    expect([question(), at()], "saved, nothing is asked").toEqual([undefined, BEFORE]);
  });

  it("asks when input is in conflict with another's change", async () => {
    await open(kind);
    await tab.typeBody("Mine ");
    await act(async () =>
      tab.app.issue.issues.acceptRead(
        { ...tab.canonical(), description_html: "<p>Theirs</p>", updated_at: new Date().toISOString() },
        tab.app.issue.captureRead()
      )
    );
    expect(text()).toContain("content_files.input.conflict");
    await go(-1);
    expect([question() === undefined, at()]).toEqual([false, HERE]);
  });

  it("asks when the description cannot be saved for an image still on its way", async () => {
    await open(kind);
    await tab.paste(undefined, [imageFile()]);
    await waitForPickerDOM(() => tab.puts.length === 1, "image PUT");
    await go(-1);
    expect([question() === undefined, at()]).toEqual([false, HERE]);
    await stay();
    expect(tab.puts[0]!.signal?.aborted, "the upload goes on").toBe(false);
  });

  it("asks while a file is on its way to an image the description was stored without, which changes nothing yet", async () => {
    await tab.setBody("<p>Original body</p><image-component></image-component>");
    await open(kind);
    await waitForPickerDOM(() => !!tab.editor()!.querySelector('input[type="file"]'), "the image's file field");
    expect(reloadAsks(), "nothing picked").toBe(false);
    await tab.select([imageFile()], tab.editor()!);
    await waitForPickerDOM(() => tab.puts.length === 1, "image PUT");
    await go(-1);
    expect([question() === undefined, at()]).toEqual([false, HERE]);
    await stay();
    expect(tab.puts[0]!.signal?.aborted, "the upload goes on").toBe(false);
    await act(async () => tab.puts[0]!.answer(new Response(null, { status: 200 })));
    await waitForPickerDOM(() => !!document.querySelector("img.image-component"), "the uploaded image");
    await go(-1);
    expect([question(), at()]).toEqual([undefined, BEFORE]);
    expect(tab.patches().at(-1)!.body).toEqual({ description_html: expect.stringMatching(/ src="[0-9a-f-]{36}"/) });
  });

  it.each([
    ["emptied", " ", "form.title.required"],
    ["too long", "x".repeat(256), "errors.field.too_long"],
  ])("asks when the title, just %s, could not be saved", async (_how, title, why) => {
    await open(kind);
    await tab.typeTitle(title);
    await go(-1);
    expect([question() === undefined, at()]).toEqual([false, HERE]);
    await stay();
    expect(tab.titleField()!.value).toBe(title);
    expect(text(), "the field says why").toContain(why);
    await tab.debounce();
    expect([text().includes("saving"), text().includes("save_failed")], "as the header does").toEqual([false, true]);
    await go(-1);
    await discard();
    expect([at(), tab.patches()]).toEqual([BEFORE, []]);
  });

  it("asks when the title cannot be saved though an earlier one is still on its way", async () => {
    await open(kind);
    tab.control.patch = () => undefined;
    await tab.typeTitle("Mine");
    await tab.debounce();
    const title = "x".repeat(300);
    await tab.typeTitle(title);
    await tab.debounce();
    expect(text(), "the header").toContain("save_failed");
    await go(-1);
    expect([question() === undefined, at()]).toEqual([false, HERE]);
    await stay();
    expect(tab.titleField()!.value).toBe(title);
    await go(-1);
    await discard();
    expect([at(), tab.patches().map((call) => call.body)]).toEqual([BEFORE, [{ name: "Mine" }]]);
  });

  it("asks while the body is withdrawn, and when its write is refused meanwhile", async () => {
    await open(kind);
    const held: Parameters<LeavingTab["control"]["patch"]>[0][] = [];
    tab.control.patch = (call) => void held.push(call);
    await tab.typeTitle("Mine");
    await tab.debounce();
    expect(held).toHaveLength(1);
    await tab.withdraw();
    expect(tab.titleField(), "withdrawn").toBeNull();
    await act(async () => held[0]!.answer(problem(500, "internal")));
    await settle(400);
    await go(-1);
    expect([question() === undefined, at()]).toEqual([false, HERE]);
  });

  it("asks nothing after a refusal once the user has typed on: the last edit is saved as he leaves", async () => {
    await open(kind);
    await refusedTitle();
    await tab.typeTitle("Mine too");
    await go(-1);
    expect([question(), at()]).toEqual([undefined, BEFORE]);
    expect(tab.patches().map((call) => call.body)).toEqual([{ name: "Mine" }, { name: "Mine too" }]);
  });

  it("asks nothing for a navigation that stays on the work item", async () => {
    await open(kind, kind === "intake" ? "?inboxIssueId=one" : "");
    await refusedTitle();
    const stays = kind === "intake" ? "?inboxIssueId=one&sidebar=closed" : "?sidebar=closed";
    await go(HERE + stays);
    expect([question(), at(), tab.titleField()!.value]).toEqual([undefined, HERE + stays, "Mine"]);
  });

  it("asks nothing once the session has ended", async () => {
    await open(kind);
    await refusedTitle();
    await act(async () => tab.app.dispose());
    await go(NEXT);
    expect([question(), at()]).toEqual([undefined, NEXT]);
  });
});

describe.each([
  ["peek", "common.close_peek_view"],
  ["intake", "close"],
] as const)("leaving the %s that the notifications page previews", (kind, close) => {
  const marked = () => tab.nerve.calls.filter((call) => call.method === "PATCH" && call.path.includes("notification"));

  it("by another notification asks first; kept, that one is neither shown nor marked read", async () => {
    await openPreview(kind);
    await refusedTitle();
    await showSecond();
    expect([question() === undefined, previewed()]).toEqual([false, "n-first"]);
    await stay();
    expect([previewed(), tab.titleField()!.value, marked()]).toEqual(["n-first", "Mine", []]);
    await showSecond();
    await discard();
    expect([question(), previewed(), marked().length]).toEqual([undefined, "n-second", 1]);
  });
  it("by its close asks first", async () => {
    await openPreview(kind);
    await refusedTitle();
    await click(allNamed("button", close)[0]);
    await settle(400);
    expect([question() === undefined, previewed()]).toEqual([false, "n-first"]);
    await stay();
    expect(tab.titleField()!.value).toBe("Mine");
    await click(allNamed("button", close)[0]);
    await settle(400);
    await discard();
    expect([question(), previewed(), tab.titleField()]).toEqual([undefined, undefined, null]);
  });
});

it("selecting another work item on the intake page is a leaving, though the page stays", async () => {
  await open("intake", "?inboxIssueId=one");
  await refusedTitle();
  await go(`${HERE}?inboxIssueId=two`);
  expect([question() === undefined, at()]).toEqual([false, `${HERE}?inboxIssueId=one`]);
  await discard();
  expect([question(), at()]).toEqual([undefined, `${HERE}?inboxIssueId=two`]);
});
