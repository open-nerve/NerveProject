// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
// The composer and the edit form of comments with the real editor, in the actual hosts of a work item's details, with
// the actual activity list, stores and HTTP client. The editor is built after its form's first commit, and again when
// what it is built with changes; the form goes on being drawn, and what Enter and the focus do is the form's.
import { act } from "react";
import { MemoryRouter } from "react-router";
import { SWRConfig } from "swr";
import { afterEach, beforeEach, expect, it, onTestFinished, vi } from "vitest";
import type { IssueComment, IssueCommentCreate, IssueCommentUpdate, IssueDetail } from "@nerve/api-client";
import type { RootStore } from "@/store/root.store";
import { StoreContext } from "@/hooks/store/store-context";
import { json, problem, type Call } from "@/lib/auth/fake-nerve";
import { until } from "@/lib/auth/fake-time";
import { pickerDOM, waitForPickerDOM } from "@/components/assets/fake-image-picker";
import { contentAssetTab } from "@/store/asset/fake-assets";
import { loadProjects } from "@/store/project/fake-projects";
import { editorDOM } from "../editor/fake-editor-dom";
import { IntakeContentRoot } from "../intake/content/root";
import type { IntakeSelectionPort } from "../intake/content/selection-port";
import { IssueDetailRoot } from "../issues/issue-detail/root";
import { IssuePeekOverview } from "../issues/peek-overview/root";

vi.mock("@/lib/auth/api-client", () => ({ tokenManager: { state: { loginId: "host" } }, publicClient: {} }));
vi.mock("@/lib/auth/use-session", () => ({ useSession: () => ({ status: "signed-in", loginId: "host" }) }));
vi.mock("@/hooks/store/store-context", async () => ({
  StoreContext: (await import("react")).createContext<RootStore | undefined>(undefined),
}));
vi.mock("@nerve/i18n", () => import("@/lib/fake-i18n"));
vi.mock("@nerve/propel/toast", () => import("@/lib/fake-toast"));
vi.mock("@/hooks/use-platform-os", () => ({ usePlatformOS: () => ({ isMobile: false }) }));
vi.mock("@/hooks/use-window-size", () => ({ default: () => [1024, 768] }));
vi.mock("@/components/editor/lite-text", () => import("@/components/editor/lite-text/editor-implementation"));
vi.mock("@/components/assets/profile-image", () => ({ ProfileAvatar: () => null }));
// What stands beside the activity in the body has no part in this.
vi.mock("@/components/editor/rich-text/description-input", () => ({ DescriptionInput: () => null }));
vi.mock("@/components/issues/title-input", () => ({ IssueTitleInput: () => null }));
vi.mock("@/components/issues/issue-detail/description-versions", () => ({ IssueDescriptionVersions: () => null }));
vi.mock("@/components/issues/issue-detail/issue-identifier", () => ({ IssueIdentifier: () => null }));
vi.mock("@/components/issues/issue-detail/reactions", () => ({ IssueReaction: () => null }));
vi.mock("@/components/issues/issue-detail/sidebar", () => ({ IssueDetailsSidebar: () => null }));
vi.mock("@/components/issues/issue-detail-widgets", () => ({ IssueDetailWidgets: () => null }));
vi.mock("@/components/issues/peek-overview/properties", () => ({ PeekOverviewProperties: () => null }));
vi.mock("@/components/issues/peek-overview/header", () => ({ IssuePeekOverviewHeader: () => null }));
vi.mock("@/components/intake/content/issue-properties", () => ({ IntakeIssueContentProperties: () => null }));
vi.mock("@/components/intake/content/widgets", () => ({ IntakeWidgets: () => null }));

type Kind = "page" | "peek" | "intake";
const KINDS = ["page", "peek", "intake"] as const;
async function fixture() {
  return pickerDOM(await contentAssetTab());
}
let tab: Awaited<ReturnType<typeof fixture>>;
let core: (call: Call) => void;
let issues: IssueDetail[];
let comments: IssueComment[];
beforeEach(async () => {
  vi.useFakeTimers();
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  localStorage.clear();
  editorDOM();
  tab = await fixture();
  // Stored as a program writes it, in other words than the editor's.
  comments = [{ ...tab.comment, comment_html: "<p>Stored</p>" }];
  issues = [tab.issue];
  core = (call) =>
    call.answer(
      json(
        200,
        issues.find((issue) => call.path.endsWith(issue.id))
      )
    );
  tab.nerve.respond = (call) => {
    if (call.method !== "GET") return;
    const [, , , , id, resource] = call.path.split("/");
    if (call.path.startsWith("/api/v0/issues/") && !resource) core(call);
    else if (resource === "comments")
      call.answer(json(200, { data: comments.filter((comment) => comment.issue_id === id), next_cursor: null }));
    else call.answer(json(200, { data: [], next_cursor: null }));
  };
});
afterEach(async () => {
  await tab?.dispose();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

/** The intake page's selection of the work item, which leaves it for nothing. */
const selection: IntakeSelectionPort = {
  kind: "page",
  leave: () => {},
  region: { current: null },
  neighbour: () => undefined,
  navigation: () => null,
};
/** Shows a work item's details as kind, in place of what was shown, as following a link to it does. */
async function show(kind: Kind, issue = tab.issue) {
  if (kind === "intake") {
    const { respond } = tab.nerve;
    tab.nerve.respond = undefined;
    await loadProjects(tab.nerve, tab.app.projectRoot.project, tab.workspace, [{ ...tab.project, intake_view: true }]);
    tab.nerve.respond = respond;
    issues = issues.map((row) => ({
      ...row,
      created_by_id: tab.app.issue.currentUserId!,
      intake: { status: "pending", snoozed_till: null, duplicate_to_id: null },
    }));
  }
  await act(async () => {
    await tab.app.issue.issues.refreshAuthoritative(issue.id);
    await tab.app.issue.issueDetail.comment.fetchComments("ws", "A", issue.id);
    await tab.app.issue.issueDetail.activity.fetchActivities("ws", "A", issue.id);
  });
  if (kind === "peek")
    act(() => tab.app.issue.issueDetail.setPeekIssue({ workspaceSlug: "ws", projectId: "A", issueId: issue.id }));
  await act(async () =>
    tab.renderer.render(
      <StoreContext.Provider value={tab.app}>
        <SWRConfig value={{ provider: () => new Map() }}>
          <MemoryRouter>
            {kind === "page" ? (
              <IssueDetailRoot workspaceSlug="ws" projectId="A" issueId={issue.id} />
            ) : kind === "peek" ? (
              <IssuePeekOverview hostScope="comments" />
            ) : (
              <IntakeContentRoot workspaceSlug="ws" projectId="A" intakeIssueId={issue.id} selection={selection} />
            )}
          </MemoryRouter>
        </SWRConfig>
      </StoreContext.Provider>
    )
  );
  await waitForPickerDOM(() => !!composer(), "the composer");
  // The editor says that it is ready from a timer of its own, long before a user has written anything in it.
  await settle();
}
type Field = HTMLElement & {
  editor: { state: { tr: { insertText(text: string): unknown } }; view: { dispatch(tr: unknown): void } };
};
const writable = '.tiptap[contenteditable="true"]';
const composer = () => document.querySelector<Field>(`form[aria-label="issue.comments.placeholder"] ${writable}`);
const card = () => document.getElementById(`comment-${tab.comment.id}`);
const editing = () => card()?.querySelector<Field>(writable) ?? null;
const text = () => document.body.textContent ?? "";
const settle = () => act(async () => vi.advanceTimersByTimeAsync(100));
/** What the user types at the field's caret. */
const type = (field: Field, words: string) =>
  act(async () => field.editor.view.dispatch(field.editor.state.tr.insertText(words)));
const enter = (field: Field) =>
  act(async () => field.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true })));
const sent = (method: "POST" | "PATCH") =>
  tab.nerve.calls.filter((call) => call.method === method && call.path.includes("comments"));
/** Chooses Edit in the comment's menu. */
async function edit() {
  await act(async () => card()!.querySelector<HTMLButtonElement>('button[aria-haspopup="menu"]')!.click());
  await waitForPickerDOM(() => !!document.querySelector('[role="menuitem"]'), "the comment's menu");
  const item = [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')].find(
    (entry) => entry.textContent === "common.actions.edit"
  )!;
  await act(async () => item.click());
  await waitForPickerDOM(() => !!editing(), "the edit form");
}
/** Its author writes the comment in another tab, and this page reads the comments again. */
async function writtenElsewhere(comment_html: string) {
  comments = comments.map((row) => ({ ...row, comment_html, updated_at: "2026-10-31T02:00:00Z" }));
  await act(async () => {
    await tab.app.issue.issueDetail.comment.fetchComments("ws", "A", tab.issue.id);
  });
}

/** The canonical re-read that change begins, held until the returned function answers it; the details stay meanwhile. */
async function reread(change: () => Promise<void>) {
  const answer = core;
  let read: Call | undefined;
  core = (call) => {
    read = call;
  };
  const shown = [card(), composer()];
  await change();
  await act(async () => until(() => !!read, "the re-read"));
  expect([card(), composer()], "the body, while it is read again").toEqual(shown);
  core = answer;
  return () => act(async () => answer(read!));
}
/** The details withdrawn, as a read again that nerve refused leaves them; the returned function reads once more. */
async function withdrawn() {
  const answer = core;
  const read = () =>
    act(async () => {
      await tab.app.issue.issues.refreshAuthoritative(tab.issue.id).catch(() => undefined);
    });
  core = (call) => call.answer(problem(503, "server_busy"));
  await read();
  expect([card(), composer()], "the body, withdrawn").toEqual([null, null]);
  core = answer;
  return async () => {
    await read();
    await waitForPickerDOM(() => !!composer(), "the body again");
  };
}
/** A browser takes the focus from what becomes inert, as the composer does while its comment is sent. */
const inert = (field: Field) => {
  expect(field.closest("[inert]"), "the composer, sending").not.toBeNull();
  field.blur();
};

it.each(KINDS)("%s: a comment nobody is editing shows what was written elsewhere, in the same editor", async (kind) => {
  await show(kind, tab.issue);
  await waitForPickerDOM(() => !!card()?.querySelector(".tiptap"), "the comment");
  const field = card()!.querySelector(".tiptap")!;
  expect(field.textContent).toBe("Stored");
  await writtenElsewhere("<p>Elsewhere</p>");
  expect([field.isConnected, field.textContent]).toEqual([true, "Elsewhere"]);
  await writtenElsewhere("<p>Stored</p>");
  expect([field.isConnected, field.textContent], "put back as it was").toEqual([true, "Stored"]);
});
it.each(KINDS)("%s: Enter in the composer of the second work item opened sends its comment once", async (kind) => {
  issues.push({ ...tab.issue, id: "issue-2", name: "Second" });
  await show(kind);
  await show(kind, issues[1]);
  await type(composer()!, "Hello");
  await enter(composer()!);
  await enter(composer()!);
  await act(async () => until(() => sent("POST").length > 0, "the comment"));
  await settle();
  expect(sent("POST").map(({ path, body }) => [path, (body as IssueCommentCreate).comment_html])).toEqual([
    ["/api/v0/issues/issue-2/comments", expect.stringContaining("Hello")],
  ]);
});

it.each(KINDS)("%s: a comment sent gives the focus back to the composer, empty, for the next one", async (kind) => {
  await show(kind);
  const field = composer()!;
  field.focus();
  await type(field, "First");
  await enter(field);
  await act(async () => until(() => sent("POST").length === 1, "the comment"));
  inert(field);
  const { comment_html } = sent("POST")[0]!.body as IssueCommentCreate;
  comments = [...comments, { ...tab.comment, id: "comment-2", comment_html }];
  await act(async () => sent("POST")[0]!.answer(json(201, comments[1])));
  await settle();
  expect(composer(), "the same editor").toBe(field);
  expect(document.activeElement).toBe(field);
  expect(field.textContent).toBe("");
  await type(field, "Second");
  await enter(field);
  await act(async () => until(() => sent("POST").length === 2, "the next comment"));
});

it("the composer is free for the next comment as soon as nerve has the one sent, its details still being read", async () => {
  await show("page");
  const field = composer()!;
  field.focus();
  await type(field, "First");
  await enter(field);
  await act(async () => until(() => sent("POST").length === 1, "the comment"));
  inert(field);
  comments = [...comments, { ...tab.comment, id: "comment-2" }];
  const follow = await reread(() => act(async () => sent("POST")[0]!.answer(json(201, comments[1]))));
  await settle();
  const free = () => [composer() === field, field.closest("[inert]"), document.activeElement === field];
  expect([...free(), field.textContent]).toEqual([true, null, true, ""]);
  await type(field, "Second");
  await enter(field);
  await settle();
  expect(sent("POST"), "in its turn").toHaveLength(1);
  inert(field);
  await follow();
  await act(async () => until(() => sent("POST").length === 2, "the next comment"));
  await settle();
  expect(field.closest("[inert]"), "the first one's reads are over, the second is still sent").not.toBeNull();
  await act(async () => sent("POST")[1]!.answer(problem(403, "forbidden")));
  await settle();
  expect([...free(), field.textContent], "refused").toEqual([true, null, true, "Second"]);
});

it.each(["sent", "followed"] as const)(
  "the composer leaves the focus to a control the user chooses while the comment is being %s",
  async (when) => {
    const chosen = document.body.appendChild(document.createElement("button"));
    onTestFinished(() => chosen.remove());
    await show("page");
    composer()!.focus();
    await type(composer()!, "First");
    await enter(composer()!);
    await act(async () => until(() => sent("POST").length === 1, "the comment"));
    inert(composer()!);
    if (when === "sent") chosen.focus();
    comments = [...comments, { ...tab.comment, id: "comment-2" }];
    const follow = await reread(() => act(async () => sent("POST")[0]!.answer(json(201, comments[1]))));
    await settle();
    expect(document.activeElement).toBe(when === "sent" ? chosen : composer());
    chosen.focus();
    await follow();
    await settle();
    expect(document.activeElement).toBe(chosen);
    // Nor does it take the focus later, when that control has gone and something else withdraws the body.
    chosen.blur();
    const reshow = await withdrawn();
    await reshow();
    await settle();
    expect(document.activeElement).toBe(document.body);
  }
);

it("a comment whose answer was lost is not sent again by Enter", async () => {
  await show("page");
  await type(composer()!, "Perhaps");
  await enter(composer()!);
  await act(async () => until(() => sent("POST").length === 1, "the comment"));
  await act(async () => sent("POST")[0]!.fail());
  await waitForPickerDOM(() => text().includes("content_files.comment.unknown"), "the unknown result");
  await enter(composer()!);
  await settle();
  expect(sent("POST")).toHaveLength(1);
  expect(composer()!.textContent).toBe("Perhaps");
});

it.each(KINDS)("%s: an edit whose answer was lost is not sent again by Enter", async (kind) => {
  await show(kind);
  await edit();
  await type(editing()!, "Mine ");
  await enter(editing()!);
  await act(async () => until(() => sent("PATCH").length === 1, "the edit"));
  await act(async () => sent("PATCH")[0]!.fail());
  await waitForPickerDOM(() => text().includes("content_files.comment.unknown"), "the unknown result");
  await enter(editing()!);
  await settle();
  expect(sent("PATCH")).toHaveLength(1);
  expect(editing()!.textContent).toContain("Mine ");
});

it("an edit in conflict with the comment written elsewhere is not sent by Enter until the user chooses", async () => {
  await show("page");
  await edit();
  await type(editing()!, "Mine ");
  await writtenElsewhere("<p>Elsewhere</p>");
  expect(text()).toContain("content_files.input.conflict");
  await enter(editing()!);
  await settle();
  expect(sent("PATCH")).toEqual([]);
  await tab.click("content_files.input.keep_editing");
  await enter(editing()!);
  await act(async () => until(() => sent("PATCH").length === 1, "the edit kept"));
  expect((sent("PATCH")[0]!.body as IssueCommentUpdate).comment_html).toContain("Mine ");
});

it("an edit begun in the menu and left as it was starts from the comment written while its details were withdrawn", async () => {
  await show("page");
  await edit();
  const reshow = await withdrawn();
  await writtenElsewhere("<p>Elsewhere</p>");
  await reshow();
  await waitForPickerDOM(() => !!editing(), "the edit form again");
  await settle();
  expect(editing()!.textContent).toBe("Elsewhere");
  expect(text()).not.toContain("content_files.input");
  await type(editing()!, "Then mine: ");
  await enter(editing()!);
  await act(async () => until(() => sent("PATCH").length === 1, "the edit"));
  const { comment_html } = sent("PATCH")[0]!.body as IssueCommentUpdate;
  expect(comment_html).toContain("Then mine: Elsewhere");
  expect(comment_html).not.toContain("Stored");
});
