// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
// Leaving a work item's detail with input of the user's that nothing will save any more (a save refused, input paused
// by a conflict or a withdrawn body, a description whose image is unfinished): it asks first, however the user leaves.
// The real details, peek, stores, editor and dialog (fake-body-images.tsx), on a data router like the app's, under the
// workspace's own layout, whose guard asks. What the layout draws besides is left out.
import { act, useEffect, type ComponentProps, type ReactNode } from "react";
import { createMemoryRouter, RouterProvider, useParams } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import WorkspaceLayout from "@/app/(all)/[workspaceSlug]/layout";
import { waitForPickerDOM } from "@/components/assets/fake-image-picker";
import { NotificationsRoot } from "@/components/workspace-notifications";
import { NotificationItem } from "@/components/workspace-notifications/card/item";
import {
  NotificationPageStateProvider,
  useNotificationPageState,
} from "@/components/workspace-notifications/page-state";
import { problem } from "@/lib/auth/fake-nerve";
import { imageFile } from "@/store/asset/fake-assets";
import { notificationOf } from "@/store/notification/fake-notifications";
import type { RootStore } from "@/store/root.store";
import { bodyImagesTab } from "./fake-body-images";
import { openIssuePeek, useOpenIssuePeek } from "./peek-overview/selection";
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

type Tab = Awaited<ReturnType<typeof bodyImagesTab>>;
let tab: Tab;
let router: ReturnType<typeof createMemoryRouter>;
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
  router?.dispose();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

const HERE = "/ws/here";
const BEFORE = "/ws/before";
const NEXT = "/ws/next";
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
let previewed: string | undefined;
function Shown({ notificationId }: { notificationId: string }) {
  const { selected, select } = useNotificationPageState();
  previewed = selected?.notificationId;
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
async function open(kind: "detail" | "peek" | "intake", query = "") {
  if (kind === "intake") await tab.toIntake();
  await tab.render(kind, (content) => onPage(content, query));
}
/** The notifications page peeks at the work item it previews; at one in its project's intake, it embeds its detail. */
async function openPreview(kind: "peek" | "intake") {
  if (kind === "intake") await tab.toIntake();
  await tab.render("detail", () => onPage(<Notifications />));
}
const settled = () => act(async () => void (await vi.advanceTimersByTimeAsync(400)));
const at = () => router.state.location.pathname + router.state.location.search;
const go = async (to: string | number) => {
  await act(async () => void (typeof to === "number" ? router.navigate(to) : router.navigate(to)));
  await settled();
};
const question = () =>
  [...document.querySelectorAll<HTMLElement>('[role="dialog"]')].find((dialog) =>
    dialog.textContent?.includes("content_files.input.leave.title")
  );
const stay = async () => {
  await tab.click("common.cancel", question());
  await settled();
};
const discard = async () => {
  await tab.click("discard", question());
  await settled();
};
const text = () => document.body.textContent ?? "";
const refuse = () => {
  tab.control.patch = (call) => call.answer(problem(500, "internal"));
};
/** The title typed and refused: it stays in its field, the failure beside it. */
async function refusedTitle() {
  refuse();
  await tab.typeTitle("Mine");
  await tab.debounce();
  expect(document.querySelector('[role="alert"]'), "the refusal").not.toBeNull();
}
/** Reads the work item again, which withdraws the body and draws it anew. */
const readAgain = () => tab.setBody(tab.canonical().description_html);
const press = (target: Element | Document, event: Event) => act(async () => void target.dispatchEvent(event));
const closings = {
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
const peeked = () => tab.app.issue.issueDetail.peekIssue !== undefined;
/** Whether the browser would ask before a reload. */
const reloadAsks = () => {
  const event = new Event("beforeunload", { cancelable: true });
  window.dispatchEvent(event);
  return event.defaultPrevented;
};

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
      how === "the close button" ? tab.button("common.close_peek_view") : tab.titleField()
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
  await settled();
  const selection = { workspaceSlug: "ws", projectId: "A", issueId: tab.issue.id };
  await act(async () => openIssuePeek(tab.app.issue.issueDetail, selection, tab.button("outside")));
  await waitForPickerDOM(() => !!tab.titleField(), "the peek again");
  await refusedTitle();
  await closings.Escape();
  await discard();
  expect([peeked(), document.activeElement]).toEqual([false, tab.button("outside")]);
});
it("peeking at another work item from the keyboard asks first too, the peek shown being replaced", async () => {
  await open("peek");
  await refusedTitle();
  await act(async () => {
    tab.button("another").focus();
    tab.button("another").click();
  });
  await settled();
  expect([question() === undefined, tab.app.issue.issueDetail.peekIssue?.issueId]).toEqual([false, tab.issue.id]);
  await stay();
  expect(document.activeElement).toBe(tab.button("another"));
  await tab.click("another");
  await settled();
  await discard();
  expect(tab.app.issue.issueDetail.peekIssue?.issueId).toBe("another");
});
it("a press inside the question is none outside the peek", async () => {
  await open("peek");
  await refusedTitle();
  await closings.Escape();
  const down = new MouseEvent("mousedown", { bubbles: true, cancelable: true });
  await press(question()!.querySelector("h3")!, down);
  await settled();
  expect([down.defaultPrevented, question() === undefined, peeked()]).toEqual([false, false, true]);
});
it("the peek's link to the work item's page is a navigation: it is asked about once, and then followed", async () => {
  await open("peek");
  await refusedTitle();
  const link = document.querySelector<HTMLAnchorElement>('a[aria-label="issue.open_in_full_screen"]')!;
  await act(async () => link.click());
  await settled();
  expect([question() === undefined, peeked(), at()]).toEqual([false, true, HERE]);
  await discard();
  expect([question(), at()]).toEqual([undefined, link.getAttribute("href")]);
});

describe("the peek turned full screen, which draws its body anew", () => {
  const fullScreen = async () => {
    const before = tab.titleField();
    await tab.click("common.toggle_peek_view_layout");
    const option = [...document.querySelectorAll<HTMLElement>('[role="option"]')].find(
      ({ textContent }) => textContent === "common.full_screen"
    );
    await act(async () => option!.click());
    await waitForPickerDOM(() => !!tab.editor() && tab.titleField() !== before, "the body drawn anew");
  };

  it("offers nothing of what the editor alone made of the description, refused: another's takes its place", async () => {
    await tab.setBody("<p>Original body</p>");
    refuse();
    await open("peek");
    await tab.debounce();
    expect(tab.patches(), "the block identities sent").toHaveLength(1);
    expect(document.querySelector('[role="alert"]'), "the refusal").not.toBeNull();
    await fullScreen();
    expect(document.querySelector('[role="alert"]'), "still refused").not.toBeNull();
    expect([text().includes("content_files.input"), reloadAsks()]).toEqual([false, false]);
    await act(async () =>
      tab.app.issue.issues.acceptRead(
        { ...tab.canonical(), description_html: '<p data-id="base">Theirs</p>', updated_at: new Date().toISOString() },
        tab.app.issue.captureRead()
      )
    );
    await settled();
    expect([tab.editor()!.textContent, text().includes("content_files.input")]).toEqual(["Theirs", false]);
    await closings.Escape();
    expect([question(), peeked()]).toEqual([undefined, false]);
  });

  it("sends what the editor alone made of the description once, and not over another's change made since", async () => {
    await tab.setBody("<p>Original body</p>");
    const { patch } = tab.control;
    const held: Parameters<typeof patch>[0][] = [];
    tab.control.patch = (call) => void held.push(call);
    await open("peek");
    await tab.debounce();
    expect(held, "the block identities, on their way").toHaveLength(1);
    await fullScreen();
    await settled();
    tab.control.patch = patch;
    await act(async () => patch(held[0]!));
    // Another's change at nerve, which the page has not read.
    patch({ ...held[0]!, body: { description_html: "<p>Theirs</p>" }, answer: () => undefined });
    await tab.debounce();
    await tab.debounce();
    expect([tab.canonical().description_html, tab.patches().length]).toEqual(["<p>Theirs</p>", 1]);
  });

  /** The title typed just before, which the body sends as it ends; nerve has yet to answer. */
  const sentAsItEnded = async () => {
    const held: Parameters<Tab["control"]["patch"]>[0][] = [];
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
    await settled();
    await closings.Escape();
    expect([question() === undefined, peeked(), tab.titleField()!.value]).toEqual([false, true, "Mine"]);
  });
});

const ways = [
  ["Back", () => go(-1), BEFORE],
  ["a navigation", () => go(NEXT), NEXT],
] as const;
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

  it("asks when input waits after its body was withdrawn, though nothing failed", async () => {
    await open(kind);
    await tab.typeBody("Mine ");
    await readAgain();
    expect(text()).toContain("content_files.input.preserved");
    if (kind === "detail") expect(text(), "its header, drawn anew, no longer knows").not.toContain("saving");
    expect(reloadAsks()).toBe(true);
    await go(-1);
    expect([question() === undefined, at()]).toEqual([false, HERE]);
    await stay();
    expect(tab.editor()!.textContent).toBe("Mine Original body");
    await tab.click("content_files.input.save");
    await settled();
    expect(reloadAsks()).toBe(false);
    await go(-1);
    expect([question(), at()], "saved, nothing is asked").toEqual([undefined, BEFORE]);
  });

  it("asks when input is in conflict with another's change", async () => {
    await open(kind);
    await tab.typeBody("Mine ");
    await act(async () =>
      tab.app.issue.issues.acceptRead(
        { ...tab.canonical(), description_html: '<p data-id="base">Theirs</p>', updated_at: new Date().toISOString() },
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
    tab.control.core = () => undefined;
    const held: Parameters<Tab["control"]["patch"]>[0][] = [];
    tab.control.patch = (call) => void held.push(call);
    await tab.typeTitle("Mine");
    await tab.debounce();
    expect(held).toHaveLength(1);
    await act(async () => void tab.app.issue.issues.refreshAuthoritative(tab.issue.id).catch(() => undefined));
    await settled();
    expect(tab.titleField(), "withdrawn").toBeNull();
    await act(async () => held[0]!.answer(problem(500, "internal")));
    await settled();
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

  it("asks nothing, nor does the browser, over what the editor alone made of the description, refused", async () => {
    await tab.setBody("<p>Original body</p>");
    refuse();
    await open(kind);
    await tab.debounce();
    await waitForPickerDOM(() => tab.patches().length === 1, "the block identities sent");
    expect(document.querySelector('[role="alert"]'), "the refusal").not.toBeNull();
    expect(reloadAsks()).toBe(false);
    await go(-1);
    expect([question(), at()]).toEqual([undefined, BEFORE]);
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
  const showSecond = async () => {
    const cards = [...document.querySelectorAll("button")].filter((card) => card.textContent?.includes("Sign-in"));
    await act(async () => cards[1]!.click());
    await settled();
  };
  const marked = () => tab.nerve.calls.filter((call) => call.method === "PATCH" && call.path.includes("notification"));

  it("by another notification asks first; kept, that one is neither shown nor marked read", async () => {
    await openPreview(kind);
    await refusedTitle();
    await showSecond();
    expect([question() === undefined, previewed]).toEqual([false, "n-first"]);
    await stay();
    expect([previewed, tab.titleField()!.value, marked()]).toEqual(["n-first", "Mine", []]);
    await showSecond();
    await discard();
    expect([question(), previewed, marked().length]).toEqual([undefined, "n-second", 1]);
  });
  it("by its close asks first", async () => {
    await openPreview(kind);
    await refusedTitle();
    await tab.click(close);
    await settled();
    expect([question() === undefined, previewed]).toEqual([false, "n-first"]);
    await stay();
    expect(tab.titleField()!.value).toBe("Mine");
    await tab.click(close);
    await settled();
    await discard();
    expect([question(), previewed, tab.titleField()]).toEqual([undefined, undefined, null]);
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
