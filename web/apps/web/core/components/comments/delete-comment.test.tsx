// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { act } from "react";
import { MemoryRouter } from "react-router";
import { SWRConfig } from "swr";
import { afterEach, beforeEach, expect, it, onTestFinished, vi } from "vitest";
import type { IssueComment } from "@nerve/api-client";
import type { RootStore } from "@/store/root.store";
import { StoreContext } from "@/hooks/store/store-context";
import { json, noContent, problem, type Call } from "@/lib/auth/fake-nerve";
import { until } from "@/lib/auth/fake-time";
import { toasts } from "@/lib/fake-toast";
import { pickerDOM, waitForPickerDOM } from "@/components/assets/fake-image-picker";
import { contentAssetTab } from "@/store/asset/fake-assets";
import { IssueDetailRoot } from "../issues/issue-detail/root";
import { IssuePeekOverview } from "../issues/peek-overview/root";

// The deletion of a comment from its menu, on the work item's page and in its peek: the actual hosts, activity list,
// composer, menu, dialog, stores and HTTP client. nerve's confirmation takes the comment's card off the page, and the
// dialog with it: that it is deleted is said all the same, and the composer, which stays, has the focus.
vi.mock("@/lib/auth/api-client", () => ({ tokenManager: { state: { loginId: "host" } }, publicClient: {} }));
vi.mock("@/lib/auth/use-session", () => ({ useSession: () => ({ status: "signed-in", loginId: "host" }) }));
vi.mock("@/hooks/store/store-context", async () => ({
  StoreContext: (await import("react")).createContext<RootStore | undefined>(undefined),
}));
vi.mock("@nerve/i18n", () => import("@/lib/fake-i18n"));
vi.mock("@nerve/propel/toast", () => import("@/lib/fake-toast"));
vi.mock("@/hooks/store/use-member", () => ({ useMember: () => ({ getUserDetails: () => undefined }) }));
vi.mock("@/hooks/use-platform-os", () => ({ usePlatformOS: () => ({ isMobile: false }) }));
vi.mock("@/hooks/use-window-size", () => ({ default: () => [1024, 768] }));
vi.mock("@/components/editor/lite-text", () => import("@/components/editor/fake-editor"));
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

async function fixture() {
  return pickerDOM(await contentAssetTab());
}
let tab: Awaited<ReturnType<typeof fixture>>;
let core: (call: Call) => void;
let comments: IssueComment[];
let path: string;
beforeEach(async () => {
  vi.useFakeTimers();
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  localStorage.clear();
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    }
  );
  vi.spyOn(Element.prototype, "getAnimations").mockReturnValue([]);
  tab = await fixture();
  toasts.length = 0;
  path = `/api/v0/issue-comments/${tab.comment.id}`;
  comments = [tab.comment];
  core = (call) => call.answer(json(200, tab.issue));
  tab.nerve.respond = (call) => {
    if (call.method !== "GET") return;
    if (call.path === `/api/v0/issues/${tab.issue.id}`) core(call);
    else if (call.path === `/api/v0/issues/${tab.issue.id}/comments`)
      call.answer(json(200, { data: comments, next_cursor: null }));
    else call.answer(json(200, { data: [], next_cursor: null }));
  };
});
afterEach(async () => {
  await tab?.dispose();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

type Kind = "page" | "peek";
const refused = { type: "error", title: "toast.error", message: "errors.server_busy" };
const deleted = { type: "success", title: "common.success", message: "issue.comments.remove.success" };
const card = () => document.getElementById(`comment-${tab.comment.id}`);
const options = () => card()!.querySelector<HTMLButtonElement>('button[aria-haspopup="menu"]')!;
const dialog = () => document.querySelector<HTMLElement>('[role="dialog"]');
const composer = () => document.querySelector('textarea[id^="add_comment_"]')?.closest("form") ?? null;
const deletions = () => tab.nerve.to(path).filter((call) => call.method === "DELETE");
const tick = (ms = 500) => act(async () => vi.advanceTimersByTimeAsync(ms));

async function render(kind: Kind) {
  // The page's route reads the activities; the peek reads them itself.
  await act(async () => {
    await tab.app.issue.issueDetail.activity.fetchActivities("ws", "A", tab.issue.id);
  });
  if (kind === "peek")
    tab.app.issue.issueDetail.setPeekIssue({ workspaceSlug: "ws", projectId: "A", issueId: tab.issue.id });
  await act(async () =>
    tab.renderer.render(
      <StoreContext.Provider value={tab.app}>
        <SWRConfig value={{ provider: () => new Map() }}>
          <MemoryRouter>
            {kind === "page" ? (
              <IssueDetailRoot workspaceSlug="ws" projectId="A" issueId={tab.issue.id} />
            ) : (
              <IssuePeekOverview hostScope="comments" />
            )}
          </MemoryRouter>
        </SWRConfig>
      </StoreContext.Provider>
    )
  );
  await waitForPickerDOM(() => !!card() && !!composer(), "the comment and the composer");
}
/** Chooses Delete in the comment's menu, as the keyboard does: from its focused button. */
async function chooseDelete() {
  await act(async () => {
    options().focus();
    options().click();
  });
  await waitForPickerDOM(() => !!document.querySelector('[role="menuitem"]'), "the comment's menu");
  const item = [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')].find(
    (entry) => entry.textContent === "common.actions.delete"
  )!;
  await act(async () => item.click());
  await tick();
}
async function ask() {
  await chooseDelete();
  expect(dialog(), "the question").not.toBeNull();
}
/** Double-clicks the dialog's Delete, which has the focus as for any press, and waits for its one request. */
async function confirm(sent = 1) {
  const submit = tab.button("delete", dialog()!);
  await act(async () => {
    submit.focus();
    submit.click();
    submit.click();
  });
  await act(async () => until(() => deletions().length === sent, "the deletion"));
  return deletions()[sent - 1]!;
}
const escape = async () => {
  await act(async () =>
    (document.activeElement ?? document.body).dispatchEvent(
      new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true })
    )
  );
  await tick();
};
/** nerve confirms the deletion, its canonical re-read of the work item held until the returned function answers it. */
async function confirmed(deletion: Call) {
  let reread: Call | undefined;
  core = (call) => {
    reread = call;
  };
  comments = [];
  await act(async () => deletion.answer(noContent()));
  const form = composer();
  await act(async () => until(() => !!reread, "the re-read"));
  await tick();
  expect([dialog(), card()], "the comment, and what asked about it").toEqual([null, null]);
  return async () => {
    await act(async () => reread!.answer(json(200, tab.issue)));
    await tick();
    expect(composer(), "the same composer").toBe(form);
  };
}

for (const kind of ["page", "peek"] as const) {
  it(`${kind}: Delete asks first, what goes with the comment said; dismissed, nothing is sent, the peek stays and the menu's button has the focus`, async () => {
    await render(kind);
    await ask();
    expect(dialog()!.textContent).toContain("issue.comments.remove.title");
    expect(dialog()!.textContent).toContain("issue.comments.remove.body");
    // The peek's own Escape and outside press are not for the dialog above it.
    await act(async () =>
      tab.button("cancel", dialog()!).dispatchEvent(new MouseEvent("mousedown", { bubbles: true }))
    );
    await tab.click("cancel", dialog()!);
    await tick();
    expect(dialog()).toBeNull();
    expect(document.activeElement).toBe(options());
    await ask();
    await escape();
    expect(dialog()).toBeNull();
    expect(document.activeElement).toBe(options());
    expect(deletions()).toHaveLength(0);
  });
  it(`${kind}: the question is busy until nerve answers, stays for another try when nerve refuses, and goes with the deleted comment, the composer having the focus`, async () => {
    await render(kind);
    await ask();
    const first = await confirm();
    await act(async () =>
      dialog()!
        .querySelectorAll("button")
        .forEach((button) => button.click())
    );
    await escape();
    expect([...dialog()!.querySelectorAll("button")].map((button) => button.disabled)).toEqual([true, true]);
    expect(deletions()).toHaveLength(1);
    await act(async () => first.answer(problem(503, "server_busy")));
    await tick();
    expect(toasts).toEqual([refused]);
    expect([...dialog()!.querySelectorAll("button")].map((button) => button.disabled)).toEqual([false, false]);
    expect(card()).not.toBeNull();
    expect(deletions()).toHaveLength(1);
    const focus = vi.spyOn(HTMLFormElement.prototype, "focus");
    const follow = await confirmed(await confirm(2));
    expect(toasts, "said as nerve deletes it").toEqual([refused, deleted]);
    expect(document.activeElement).toBe(composer());
    await follow();
    expect(document.activeElement).toBe(composer());
    expect(focus.mock.calls, "the view stays where it is").toEqual([[{ preventScroll: true }]]);
    expect([card(), dialog(), document.querySelector("[inert]")]).toEqual([null, null, null]);
    expect(deletions()).toHaveLength(2);
    expect(toasts, "and once").toEqual([refused, deleted]);
  });
  it.each<[string, (deletion: Call) => void, (typeof toasts)[number][]]>([
    ["says that the comment is deleted", (deletion) => deletion.answer(noContent()), [deleted]],
    [
      "names the work item, refused",
      (deletion) => deletion.answer(problem(503, "server_busy")),
      [{ ...refused, title: "content_files.input.not_saved.change" }],
    ],
  ])(`${kind}: left before nerve answers, it %s`, async (_what, settle, said) => {
    await render(kind);
    await ask();
    const deletion = await confirm();
    await act(async () => tab.renderer.render(null));
    expect(card()).toBeNull();
    comments = [];
    await act(async () => settle(deletion));
    await tick();
    expect(toasts).toEqual(said);
  });
  it(`${kind}: the composer takes the focus from what had it before the body, but not from a control the user chooses during the re-read`, async () => {
    const before = document.body.appendChild(document.createElement("button"));
    const chosen = document.body.appendChild(document.createElement("button"));
    onTestFinished(() => [before, chosen].forEach((button) => button.remove()));
    before.focus();
    await render(kind);
    await ask();
    let follow = await confirmed(await confirm());
    expect(document.activeElement).toBe(composer());
    await follow();
    // Another comment, the focus moved during its re-read.
    comments = [tab.comment];
    await act(async () => {
      await tab.app.issue.issueDetail.comment.fetchComments("ws", "A", tab.issue.id);
    });
    await waitForPickerDOM(() => !!card(), "another comment");
    await ask();
    follow = await confirmed(await confirm(2));
    chosen.focus();
    await follow();
    expect(document.activeElement).toBe(chosen);
  });
}
it("the question goes with its comment when that is deleted elsewhere, leaving the page usable and nothing sent or said", async () => {
  await render("page");
  await ask();
  comments = [];
  await act(async () => {
    await tab.app.issue.issueDetail.comment.fetchComments("ws", "A", tab.issue.id);
  });
  await tick();
  expect([card(), dialog(), document.querySelector("[inert]")]).toEqual([null, null, null]);
  expect(document.documentElement.style.overflow).toBe("");
  expect(composer()).not.toBeNull();
  expect(deletions()).toHaveLength(0);
  expect(toasts).toEqual([]);
});
it.each(["open", "busy"] as const)("the end of the session closes the %s question and says nothing", async (state) => {
  await render("page");
  await ask();
  const deletion = state === "busy" ? await confirm() : undefined;
  await act(async () => tab.app.dispose());
  await act(async () => deletion?.answer(noContent()));
  await tick();
  expect([card(), dialog(), document.querySelector("[inert]")]).toEqual([null, null, null]);
  expect(document.documentElement.style.overflow).toBe("");
  expect(toasts).toEqual([]);
});
