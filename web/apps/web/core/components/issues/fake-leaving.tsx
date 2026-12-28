/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */

// A page of the workspace with one work item open, for the tests of what leaving it asks: the real details, peek, intake
// and notifications, stores, editors and dialogs (fake-body-images.tsx), on a data router like the app's, under the
// app's own layouts, whose guard asks. A test file mocks what the layouts and the details draw besides.

import { act, useEffect, type ComponentProps, type ReactNode } from "react";
import { createMemoryRouter, RouterProvider, useParams } from "react-router";
import { button, click, key, settle } from "@/lib/fake-dom";
import WorkspaceLayout from "@/app/(all)/[workspaceSlug]/layout";
import AppLayout from "@/app/(all)/layout";
import { waitForPickerDOM } from "@/components/assets/fake-image-picker";
import { editorDOM } from "@/components/editor/fake-editor-dom";
import { NotificationsRoot } from "@/components/workspace-notifications";
import { NotificationItem } from "@/components/workspace-notifications/card/item";
import {
  NotificationPageStateProvider,
  useNotificationPageState,
} from "@/components/workspace-notifications/page-state";
import { useSignOut } from "@/components/common/use-sign-out";
import { json, type Call } from "@/lib/auth/fake-nerve";
import { notificationOf } from "@/store/notification/fake-notifications";
import { bodyImagesTab } from "./fake-body-images";
import { useOpenIssuePeek } from "./peek-overview/selection";

export type LeavingTab = Awaited<ReturnType<typeof bodyImagesTab>>;
let tab: LeavingTab;
let router: ReturnType<typeof createMemoryRouter> | undefined;
/** The stores the page is drawn over, and nerve; closeTab ends them after each test. */
export async function leavingTab() {
  editorDOM();
  tab = await bodyImagesTab();
  const { workspace, nerve } = tab;
  const respond = nerve.respond;
  // the menu of the workspaces reads them as it opens
  nerve.respond = (call) =>
    call.path === "/api/v0/workspaces" ? call.answer(json(200, { data: [workspace] })) : respond?.(call);
  return tab;
}
export async function closeTab() {
  await tab?.dispose();
  router?.dispose();
}

export const HERE = "/ws/projects";
export const BEFORE = "/ws/drafts";
export const NEXT = "/ws/workspace-views";
/** The account's settings, which are of no workspace. */
export const ACCOUNT = "/settings/profile/general";
function Workspace() {
  return <WorkspaceLayout {...({ params: useParams() } as ComponentProps<typeof WorkspaceLayout>)} />;
}
/** What signs out there: in the app, a command of the palette. */
function Account() {
  const signOut = useSignOut();
  return (
    <button type="button" onClick={() => void signOut()}>
      sign_out
    </button>
  );
}
/** A row of a list, which peeks at another work item. */
function Row() {
  const peekAt = useOpenIssuePeek();
  return (
    <button type="button" onClick={() => peekAt({ workspaceSlug: "ws", projectId: "A", issueId: "another" })}>
      another
    </button>
  );
}
/** The notifications page: the cards of two notifications of the work item, the first one's preview shown. */
function Notifications() {
  const of = { workspace_id: tab.workspace.id, project_id: "A", issue_id: tab.issue.id };
  return (
    <NotificationPageStateProvider>
      <Shown notificationId="n-first" />
      <NotificationItem notification={notificationOf("first", of)} />
      <NotificationItem notification={notificationOf("second", of)} />
      <NotificationsRoot />
    </NotificationPageStateProvider>
  );
}
let shown: string | undefined;
/** The notification whose preview the page shows. */
export const previewed = () => shown;
function Shown({ notificationId }: { notificationId: string }) {
  const { selected, select } = useNotificationPageState();
  shown = selected?.notificationId;
  useEffect(() => select({ notificationId, issueId: tab.issue.id, projectId: "A" }), [select, notificationId]);
  return null;
}
/** The page the user came to from BEFORE; it has controls outside the peek. */
function onPage(content: ReactNode, query = "") {
  const page = (
    <>
      <button type="button">outside</button>
      <Row />
      {content}
    </>
  );
  router = createMemoryRouter(
    [
      {
        element: <AppLayout />,
        children: [
          {
            path: "/:workspaceSlug",
            element: <Workspace />,
            children: [
              { path: "projects", element: page },
              { path: "*", element: null },
            ],
          },
          { path: ACCOUNT, element: <Account /> },
        ],
      },
    ],
    { initialEntries: [BEFORE, HERE + query], initialIndex: 1 }
  );
  return <RouterProvider router={router} />;
}
export async function open(kind: "detail" | "peek" | "intake", query = "") {
  if (kind === "intake") await tab.toIntake();
  await tab.render(kind, (content) => onPage(content, query));
}
/** The notifications page peeks at the work item it previews; at one in its project's intake, it embeds its detail. */
export async function openPreview(kind: "peek" | "intake") {
  if (kind === "intake") await tab.toIntake();
  await tab.render("detail", () => onPage(<Notifications />));
}
/** Presses the card of the second notification. */
export async function showSecond() {
  const cards = [...document.querySelectorAll("button")].filter((card) => card.textContent?.includes("Sign-in"));
  await act(async () => cards[1]!.click());
  await settle(400);
}

export const at = () => router!.state.location.pathname + router!.state.location.search;
export const go = async (to: string | number) => {
  await act(async () => void (typeof to === "number" ? router!.navigate(to) : router!.navigate(to)));
  await settle(400);
};
/** The two ways the router takes the user off the page, and where each takes them. */
export const ways = [
  ["Back", () => go(-1), BEFORE],
  ["a navigation", () => go(NEXT), NEXT],
] as const;
const send = (target: Element | Document, event: Event) => act(async () => void target.dispatchEvent(event));
/** The ways of closing the peek; each gives the event it was, if it is one that others hear. */
export const closings = {
  "a press outside": async () => {
    const down = new MouseEvent("mousedown", { bubbles: true, cancelable: true });
    await send(button("outside"), down);
    await settle(400);
    return down;
  },
  Escape: async () => {
    // An editor takes the Escape pressed in it, which it knows by the key's code.
    const down = new KeyboardEvent("keydown", { key: "Escape", keyCode: 27, bubbles: true, cancelable: true });
    await send(document.activeElement!, down);
    await settle(400);
    return down;
  },
  "the close button": async () => {
    await act(async () => {
      button("common.close_peek_view").focus();
      button("common.close_peek_view").click();
    });
    await settle(400);
    return undefined;
  },
};
export const peeked = () => tab.app.issue.issueDetail.peekIssue !== undefined;

/** What the user writes a comment in. */
type Field = HTMLElement & {
  editor: {
    state: { tr: Transaction; selection: { from: number }; doc: { content: { size: number } } };
    view: { dispatch(tr: Transaction): void };
  };
};
type Transaction = { insertText(text: string): Transaction; delete(from: number, to: number): Transaction };
const writable = '.tiptap[contenteditable="true"]';
export const form = () => document.querySelector<HTMLElement>('form[aria-label="issue.comments.placeholder"]');
export const composer = () => form()?.querySelector<Field>(writable) ?? null;
/** The comment that nerve has, and the editor in it while the user edits it. */
export const card = () => document.getElementById(`comment-${tab.comment.id}`);
export const editing = () => card()?.querySelector<Field>(writable) ?? null;
export const untilComments = () =>
  waitForPickerDOM(() => !!composer() && !!card()?.querySelector(".tiptap"), "the comments");
export const write = (field: Field, words: string) =>
  act(async () => {
    field.focus();
    field.editor.view.dispatch(field.editor.state.tr.insertText(words));
  });
/** The user deletes the last characters before the caret. */
export const erase = (field: Field, count: number) =>
  act(async () => {
    const { from } = field.editor.state.selection;
    field.editor.view.dispatch(field.editor.state.tr.delete(from - count, from));
  });
export const empty = (field: Field) =>
  act(async () => {
    const { tr, doc } = field.editor.state;
    field.editor.view.dispatch(tr.delete(0, doc.content.size));
  });
export const enter = (field: Field) => key("Enter", {}, field);
/** Chooses Edit in the comment's menu. */
export async function edit() {
  await act(async () => card()!.querySelector<HTMLButtonElement>('button[aria-haspopup="menu"]')!.click());
  await waitForPickerDOM(() => !!document.querySelector('[role="menuitem"]'), "the comment's menu");
  const items = [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')];
  await act(async () => items.find(({ textContent }) => textContent === "common.actions.edit")!.click());
  await waitForPickerDOM(() => !!editing(), "the edit form");
}
/** nerve keeps what is sent to it from now on, to answer when the test does. */
const heldAnswers = (kind: "comment" | "patch") => {
  const held: Call[] = [];
  const answer = tab.control[kind];
  tab.control[kind] = (call) => void held.push(call);
  return { held, answer: (call: Call) => act(async () => answer(call)) };
};
export const heldComments = () => heldAnswers("comment");
/** The titles and descriptions. */
export const heldTexts = () => heldAnswers("patch");

/** The question whether to let go of what is not saved, if it is asked. */
export const question = () =>
  [...document.querySelectorAll<HTMLElement>('[role="dialog"]')].find((dialog) =>
    dialog.textContent?.includes("content_files.input.leave.title")
  );
export const asked = () => question() !== undefined;
export const stay = async () => {
  await click("common.cancel", question());
  await settle(400);
};
export const discard = async () => {
  await click("discard", question());
  await settle(400);
};
/** Whether the browser would ask before a reload. */
export const reloadAsks = () => {
  const event = new Event("beforeunload", { cancelable: true });
  window.dispatchEvent(event);
  return event.defaultPrevented;
};
/** The body withdrawn by a read again that failed, and drawn anew by the next, with the input kept. */
export const redrawn = async () => (await tab.withdraw())();
export const text = () => document.body.textContent ?? "";
