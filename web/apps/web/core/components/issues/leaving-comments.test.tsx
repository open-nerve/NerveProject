// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
// Leaving a work item's detail with a comment half written, or an edit of one: only the user sends it, so it is asked
// about as a title that was refused is (leaving.test.tsx), and nothing is asked when there is none, or it has been sent.
// The real activity, composer and edit form in the real details (fake-leaving.tsx).
import { act, type ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { IssueCommentCreate } from "@nerve/api-client";
import { click, settle } from "@/lib/fake-dom";
import { waitForPickerDOM } from "@/components/assets/fake-image-picker";
import { json, problem, type Call } from "@/lib/auth/fake-nerve";
import { imageFile } from "@/store/asset/fake-assets";
import {
  asked,
  at,
  BEFORE,
  card,
  closeTab,
  closings,
  composer,
  discard,
  edit,
  editing,
  empty,
  enter,
  erase,
  form,
  go,
  heldComments,
  HERE,
  leavingTab,
  open,
  openPreview,
  peeked,
  previewed,
  redrawn,
  reloadAsks,
  showSecond,
  stay,
  text,
  write,
  untilComments,
  ways,
  type LeavingTab,
} from "./fake-leaving";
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
vi.mock("@/components/assets/profile-image", () => ({ ProfileAvatar: () => null }));
vi.mock("@/hooks/use-window-size", () => ({ default: () => [1024, 768] }));
vi.mock("@/components/issues/issue-detail/description-versions", () => ({ IssueDescriptionVersions: () => null }));
vi.mock("@/components/issues/issue-detail/issue-identifier", () => ({ IssueIdentifier: () => null }));
vi.mock("@/components/issues/issue-detail/reactions", () => ({ IssueReaction: () => null }));
vi.mock("@/components/issues/issue-detail/sidebar", () => ({ IssueDetailsSidebar: () => null }));
vi.mock("@/components/issues/issue-detail-widgets", () => ({ IssueDetailWidgets: () => null }));
vi.mock("@/components/issues/peek-overview/properties", () => ({ PeekOverviewProperties: () => null }));
vi.mock("@/components/intake/content/issue-properties", () => ({ IntakeIssueContentProperties: () => null }));
vi.mock("@/components/intake/content/widgets", () => ({ IntakeWidgets: () => null }));

let tab: LeavingTab;
beforeEach(async () => {
  vi.useFakeTimers();
  localStorage.clear();
  tab = await leavingTab();
  // The page's route reads the activities; the peek and the intake read them themselves.
  await act(async () => void (await tab.app.issue.issueDetail.activity.fetchActivities("ws", "A", tab.issue.id)));
});
afterEach(async () => {
  await closeTab();
});

const sent = () =>
  tab.nerve.calls
    .filter((call) => ["POST", "PATCH"].includes(call.method) && call.path.includes("comments"))
    .map((call) => (call.body as IssueCommentCreate).comment_html.replace(/<[^>]+>/g, ""));

describe.each(["detail", "peek", "intake"] as const)("leaving the page of the %s", (kind) => {
  it.each(ways)("by %s asks first about a comment half written", async (_how, leave, to) => {
    await open(kind);
    await untilComments();
    await write(composer()!, "Mine");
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
    await untilComments();
    await write(composer()!, "   ");
    expect(reloadAsks(), "blanks").toBe(false);
    await write(composer()!, "Mine");
    expect(reloadAsks(), "words").toBe(true);
    await erase(composer()!, 7);
    expect(composer()!.textContent).toBe("");
    await go(-1);
    expect([asked(), at()]).toEqual([false, BEFORE]);
  });

  it("asks nothing once the comment is sent, though nerve has yet to answer", async () => {
    await open(kind);
    await untilComments();
    const { held, answer } = heldComments();
    await write(composer()!, "Mine");
    await enter(composer()!);
    await settle(400);
    expect(held).toHaveLength(1);
    expect(reloadAsks(), "a reload may cut it off").toBe(true);
    await go(-1);
    expect([asked(), at()]).toEqual([false, BEFORE]);
    await answer(held[0]!);
    expect(sent()).toEqual(["Mine"]);
  });

  it("asks nothing after a comment that nerve has, and again about the next one", async () => {
    await open(kind);
    await untilComments();
    const before = composer();
    await write(composer()!, "First");
    await enter(composer()!);
    await settle(400);
    expect([sent(), composer()!.textContent, reloadAsks()]).toEqual([["First"], "", false]);
    expect(composer(), "the same one").toBe(before);
    await write(composer()!, "Second");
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
    await untilComments();
    tab.control.comment = fail;
    await write(composer()!, "Mine");
    await enter(composer()!);
    await settle(400);
    await go(-1);
    expect([asked(), at(), sent()]).toEqual([true, HERE, ["Mine"]]);
    await stay();
    expect(composer()!.textContent).toBe("Mine");
  });

  it("asks about an edit of a comment once the user has changed it, and no more once it is cancelled", async () => {
    await open(kind);
    await untilComments();
    await edit();
    await settle(400);
    expect(reloadAsks(), "the edit, untouched").toBe(false);
    await write(editing()!, "Mine ");
    await go(-1);
    expect([asked(), at()]).toEqual([true, HERE]);
    await stay();
    expect(editing()!.textContent).toContain("Mine ");
    await click("common.cancel", card()!);
    await settle(400);
    await go(-1);
    expect([asked(), at(), sent()]).toEqual([false, BEFORE, []]);
  });

  it("asks nothing about an edit left as it was, though the editor writes what nerve stores in other words", async () => {
    const stored = { ...tab.comment, comment_html: "<p>It&#39;s &#34;here&#34;</p>" };
    const respond = tab.nerve.respond!;
    tab.nerve.respond = (call) =>
      call.method === "GET" && call.path === `/api/v0/issues/${tab.issue.id}/comments`
        ? call.answer(json(200, { data: [stored], next_cursor: null }))
        : respond(call);
    await tab.readComments([stored]);
    await open(kind);
    await untilComments();
    await edit();
    expect(editing()!.textContent).toBe(`It's "here"`);
    await write(editing()!, "x");
    await erase(editing()!, 1);
    await settle(400);
    await go(-1);
    expect([asked(), at(), sent()]).toEqual([false, BEFORE, []]);
  });

  it("asks nothing about an edit that is sent", async () => {
    await open(kind);
    await untilComments();
    await edit();
    await write(editing()!, "Mine ");
    await enter(editing()!);
    await waitForPickerDOM(() => !!card() && !editing(), "the comment as nerve has it");
    await settle(400);
    await go(-1);
    expect([asked(), at(), sent().length]).toEqual([false, BEFORE, 1]);
  });

  it("asks while the body is withdrawn, and once it is drawn anew with the comment in it", async () => {
    await open(kind);
    await untilComments();
    await write(composer()!, "Mine");
    const redraw = await tab.withdraw();
    expect(composer(), "withdrawn").toBeNull();
    await go(-1);
    expect([asked(), at()]).toEqual([true, HERE]);
    await stay();
    await redraw();
    await untilComments();
    await go(-1);
    expect([asked(), composer()!.textContent]).toEqual([true, "Mine"]);
  });
});

describe("a comment sent just before its body was withdrawn", () => {
  const sendAndRedraw = async (field: typeof composer) => {
    const { held, answer } = heldComments();
    await enter(field()!);
    await settle(400);
    expect(held).toHaveLength(1);
    const before = field();
    await redrawn();
    await waitForPickerDOM(() => !!field() && field() !== before, "the body drawn anew");
    return Object.assign(() => answer(held[0]!), {
      refuse: () => act(async () => held[0]!.answer(problem(403, "forbidden"))),
    });
  };
  const says = (...keys: string[]) => keys.map((key) => text().includes(key));
  const [UNKNOWN, CONFLICT, REFUSED] = [
    "content_files.comment.unknown",
    "content_files.input.conflict",
    "errors.forbidden",
  ];
  it("is sent all the same once nerve has it: nothing is asked, and the composer is empty", async () => {
    await open("detail");
    await untilComments();
    await write(composer()!, "Mine");
    const answer = await sendAndRedraw(composer);
    await answer();
    await settle(400);
    await untilComments();
    expect([composer()!.textContent, text().includes("content_files.comment.unknown")]).toEqual(["", false]);
    await go(-1);
    expect([asked(), at(), sent()]).toEqual([false, BEFORE, ["Mine"]]);
  });
  it("empties the composer drawn since, without drawing it once more", async () => {
    await open("detail");
    await untilComments();
    await write(composer()!, "Mine");
    const answer = await sendAndRedraw(composer);
    const drawn = composer();
    expect(drawn!.textContent).toBe("Mine");
    await answer();
    await settle(400);
    expect([composer() === drawn, drawn!.textContent]).toEqual([true, ""]);
  });
  it("takes what was sent off the composer drawn since, and leaves the file chosen in it for the next one", async () => {
    const chosen = (name: string) => !!form()!.querySelector(`button[aria-label="content_files.remove ${name}"]`);
    const choose = async (name: string) => {
      const { length } = tab.puts;
      await tab.select([new File(["body"], name, { type: "text/plain" })], form()!);
      await click("content_files.upload", form()!);
      await waitForPickerDOM(() => tab.puts.length > length, "the file's PUT");
      await act(async () => tab.puts[length]!.answer(new Response(null, { status: 200 })));
      await waitForPickerDOM(() => chosen(name), "the file, ready");
    };
    await open("detail");
    await untilComments();
    await write(composer()!, "Mine");
    await choose("first.txt");
    const answer = await sendAndRedraw(composer);
    await waitForPickerDOM(() => chosen("first.txt"), "the file sent, in the body drawn since");
    await choose("next.txt");
    await answer();
    await settle(400);
    expect([composer()!.textContent, chosen("first.txt"), chosen("next.txt")]).toEqual(["", false, true]);
    await go(-1);
    expect([asked(), at()]).toEqual([true, HERE]);
    await stay();
    await write(composer()!, "Next");
    await enter(composer()!);
    await settle(400);
    expect(sent()).toEqual(["Mine", "Next"]);
    // Their IDs count the files as they were chosen.
    const files = tab.nerve.calls.flatMap(({ body }) => {
      const ids = (body as Partial<IssueCommentCreate> | undefined)?.attachment_ids;
      return ids ? [ids.map((id) => id.at(-1))] : [];
    });
    expect(files).toEqual([["1"], ["2"]]);
  });
  it.each([
    ["new comment", composer],
    ["edit", editing],
  ] as const)(
    "says why nerve refused a %s in the body drawn since, which keeps what was written on",
    async (kind, field) => {
      await open("detail");
      await untilComments();
      if (kind === "edit") await edit();
      await write(field()!, "Mine ");
      const answer = await sendAndRedraw(field);
      const drawn = field();
      await write(drawn!, "More ");
      expect(says(UNKNOWN, REFUSED)).toEqual([true, false]);
      await answer.refuse();
      await settle(400);
      expect([field() === drawn, drawn!.textContent!.includes("More ")]).toEqual([true, true]);
      expect(says(UNKNOWN, REFUSED, CONFLICT)).toEqual([false, true, false]);
      await enter(drawn!);
      await settle(400);
      expect(sent().at(-1)).toContain("More ");
    }
  );
  it("leaves an edit what was written on since, on the comment as nerve has it now", async () => {
    await open("detail");
    await untilComments();
    await edit();
    await write(editing()!, "Mine ");
    const answer = await sendAndRedraw(editing);
    await write(editing()!, "More ");
    await answer();
    await settle(400);
    expect(editing()!.textContent).toContain("More ");
    expect(says(UNKNOWN, CONFLICT)).toEqual([false, false]);
  });
  it("leaves the user what was written on since", async () => {
    await open("detail");
    await untilComments();
    await write(composer()!, "Mine");
    const answer = await sendAndRedraw(composer);
    await write(composer()!, "More ");
    await answer();
    await settle(400);
    await untilComments();
    expect([composer()!.textContent!.includes("More "), ...says(UNKNOWN)]).toEqual([true, false]);
    await go(-1);
    expect([asked(), at()]).toEqual([true, HERE]);
  });
  it("ends an edit too", async () => {
    await open("detail");
    await untilComments();
    await edit();
    await write(editing()!, "Mine ");
    const answer = await sendAndRedraw(editing);
    await answer();
    await settle(400);
    await untilComments();
    expect([editing(), card()!.textContent!.includes("Mine Original comment")]).toEqual([null, true]);
    await go(-1);
    expect([asked(), at()]).toEqual([false, BEFORE]);
  });
  it("does not end the edit begun since, in place of the one that was sent", async () => {
    await open("detail");
    await untilComments();
    await edit();
    await write(editing()!, "Mine ");
    const answer = await sendAndRedraw(editing);
    await click("common.cancel", card()!);
    await edit();
    await write(editing()!, "Another ");
    await answer();
    await settle(400);
    await untilComments();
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
    await click("content_files.upload", form()!);
    await waitForPickerDOM(() => tab.puts.length === 1, "the file's PUT");
  };
  const paste = async (field = composer()) => {
    await tab.paste(undefined, [imageFile()], field);
    await waitForPickerDOM(() => tab.puts.length === 1, "the image's PUT");
  };
  beforeEach(async () => {
    await open("detail");
    await untilComments();
  });

  it("an image on its way, and then in the comment, is asked about, the question open meanwhile", async () => {
    await paste();
    await go(-1);
    expect([asked(), at()]).toEqual([true, HERE]);
    await arrive();
    await waitForPickerDOM(() => !!form()!.querySelector("img.image-component"), "the image");
    await settle(400);
    expect(asked(), "the question stays as the image comes").toBe(true);
    await stay();
    await go(-1);
    await discard();
    expect([at(), sent()]).toEqual([BEFORE, []]);
  });
  it("an image on its way to an edit, and then in it, is asked about", async () => {
    await edit();
    await empty(editing()!);
    expect(reloadAsks(), "an edit that erased everything").toBe(false);
    await paste(editing());
    await go(-1);
    expect([asked(), at()]).toEqual([true, HERE]);
    await arrive();
    await waitForPickerDOM(() => !!card()!.querySelector("img.image-component"), "the image");
    await settle(400);
    await stay();
    await go(-1);
    await discard();
    expect([at(), sent()]).toEqual([BEFORE, []]);
  });
  it("an image that failed, or was cancelled, is none: it keeps the comment from being sent", async () => {
    await paste();
    await act(async () => tab.puts[0]!.fail());
    await waitForPickerDOM(() => !!form()!.querySelector('.image-upload-component [role="alert"]'), "the failure");
    await settle(400);
    expect(reloadAsks()).toBe(false);
    const { respond } = tab.nerve;
    tab.nerve.respond = (call) => (call.path.endsWith("/complete") ? undefined : respond?.(call));
    await click("common.retry", form());
    expect(reloadAsks(), "tried again").toBe(true);
    await click("common.cancel", form());
    await settle(400);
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
    await settle(400);
    expect(asked(), "the question stays as the file comes").toBe(true);
    await stay();
    await act(async () => removal()!.click());
    await settle(400);
    await go(-1);
    expect([asked(), at()]).toEqual([false, BEFORE]);
  });
  const removal = () => form()!.querySelector<HTMLButtonElement>('button[aria-label="content_files.remove notes.txt"]');
  it("an attachment that failed is none", async () => {
    await attach();
    await act(async () => tab.puts[0]!.fail());
    await settle(400);
    await go(-1);
    expect([asked(), at()]).toEqual([false, BEFORE]);
  });
});

it("asks about a comment that the work item, archived meanwhile, no longer shows", async () => {
  await open("detail");
  await untilComments();
  await write(composer()!, "Mine");
  const archived = { ...tab.canonical(), archived_at: "2026-11-30", updated_at: new Date().toISOString() };
  await act(async () => tab.app.issue.issues.acceptRead(archived, tab.app.issue.captureRead()));
  await settle(400);
  expect(composer()).toBeNull();
  await go(-1);
  expect([asked(), at()]).toEqual([true, HERE]);
});

it("asks nothing about an edit whose comment is deleted elsewhere", async () => {
  await open("detail");
  await untilComments();
  await edit();
  await write(editing()!, "Mine ");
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
    await untilComments();
    await write(composer()!, "Mine");
    // The editor takes an Escape pressed in it: the peek closes by one pressed beside it.
    const besideEditor = () => act(async () => composer()!.blur());
    await besideEditor();
    await close();
    expect([asked(), peeked()]).toEqual([true, true]);
    await stay();
    expect([peeked(), composer()!.textContent]).toEqual([true, "Mine"]);
    await besideEditor();
    await close();
    await discard();
    expect([asked(), peeked(), sent()]).toEqual([false, false, []]);
  });
  it("asks nothing with nothing written", async () => {
    await open("peek");
    await untilComments();
    await close();
    expect([asked(), peeked()]).toEqual([false, false]);
  });
});

it.each(["peek", "intake"] as const)(
  "showing another notification asks first about a comment half written in the %s the first one previews",
  async (kind) => {
    await openPreview(kind);
    await untilComments();
    await write(composer()!, "Mine");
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
  await untilComments();
  await write(composer()!, "Mine");
  await go(`${HERE}?inboxIssueId=two`);
  expect([asked(), at()]).toEqual([true, `${HERE}?inboxIssueId=one`]);
});
