/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */

// A page of the workspace with one work item open, for the tests of what leaving it asks: the real details, peek, intake
// and notifications, stores, editors and dialogs (fake-body-images.tsx), on a data router like the app's, under the
// workspace's own layout, whose guard asks. A test file mocks what the layout and the details draw besides.

import { act, useEffect, type ComponentProps, type ReactNode } from "react";
import { createMemoryRouter, RouterProvider, useParams } from "react-router";
import { vi } from "vitest";
import WorkspaceLayout from "@/app/(all)/[workspaceSlug]/layout";
import { editorDOM } from "@/components/editor/fake-editor-dom";
import { NotificationsRoot } from "@/components/workspace-notifications";
import { NotificationItem } from "@/components/workspace-notifications/card/item";
import {
  NotificationPageStateProvider,
  useNotificationPageState,
} from "@/components/workspace-notifications/page-state";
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
  return tab;
}
export async function closeTab() {
  await tab?.dispose();
  router?.dispose();
}

export const HERE = "/ws/here";
export const BEFORE = "/ws/before";
export const NEXT = "/ws/next";
function Workspace() {
  return <WorkspaceLayout {...({ params: useParams() } as ComponentProps<typeof WorkspaceLayout>)} />;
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
        path: "/:workspaceSlug",
        element: <Workspace />,
        children: [
          { path: "here", element: page },
          { path: "*", element: null },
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
  await settled();
}

export const settled = () => act(async () => void (await vi.advanceTimersByTimeAsync(400)));
export const at = () => router!.state.location.pathname + router!.state.location.search;
export const go = async (to: string | number) => {
  await act(async () => void (typeof to === "number" ? router!.navigate(to) : router!.navigate(to)));
  await settled();
};
/** The two ways the router takes the user off the page, and where each takes them. */
export const ways = [
  ["Back", () => go(-1), BEFORE],
  ["a navigation", () => go(NEXT), NEXT],
] as const;
const press = (target: Element | Document, event: Event) => act(async () => void target.dispatchEvent(event));
/** The ways of closing the peek; each gives the event it was, if it is one that others hear. */
export const closings = {
  "a press outside": async () => {
    const down = new MouseEvent("mousedown", { bubbles: true, cancelable: true });
    await press(tab.button("outside"), down);
    await settled();
    return down;
  },
  Escape: async () => {
    const down = new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true });
    await press(document.activeElement!, down);
    await settled();
    return down;
  },
  "the close button": async () => {
    await act(async () => {
      tab.button("common.close_peek_view").focus();
      tab.button("common.close_peek_view").click();
    });
    await settled();
    return undefined;
  },
};
export const peeked = () => tab.app.issue.issueDetail.peekIssue !== undefined;

/** The question whether to let go of what is not saved, if it is asked. */
export const question = () =>
  [...document.querySelectorAll<HTMLElement>('[role="dialog"]')].find((dialog) =>
    dialog.textContent?.includes("content_files.input.leave.title")
  );
export const stay = async () => {
  await tab.click("common.cancel", question());
  await settled();
};
export const discard = async () => {
  await tab.click("discard", question());
  await settled();
};
/** Whether the browser would ask before a reload. */
export const reloadAsks = () => {
  const event = new Event("beforeunload", { cancelable: true });
  window.dispatchEvent(event);
  return event.defaultPrevented;
};
/** Reads the work item again, which withdraws the body and draws it anew. */
export const readAgain = () => tab.setBody(tab.canonical().description_html);
export const text = () => document.body.textContent ?? "";
