// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
// The last save of a title or a description goes on once the user has left its work item, and nothing is asked about it
// (leaving.test.tsx). When nerve refuses it after all, a toast names the work item and what was not saved: once, and
// never beside the one that the detail, shown still, says itself. The page is fake-leaving.tsx's; a text is its key,
// then the values it was given.
import { act, type ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { problem, type Call } from "@/lib/auth/fake-nerve";
import { toasts } from "@/lib/fake-toast";
import { loadProjects } from "@/store/project/fake-projects";
import type { RootStore } from "@/store/root.store";
import {
  asked,
  at,
  BEFORE,
  closeTab,
  closings,
  discard,
  go,
  HERE,
  heldTexts,
  leavingTab,
  NEXT,
  open,
  openPreview,
  settled,
  showSecond,
  type LeavingTab,
} from "./fake-leaving";
const session = vi.hoisted(() => ({ state: { loginId: "images" } }));
vi.mock("@/lib/auth/api-client", () => ({ tokenManager: session, publicClient: {} }));
vi.mock("@/lib/auth/use-session", () => ({ useSession: () => ({ status: "signed-in", loginId: "images" }) }));
vi.mock("@/lib/store-context", async () => ({
  StoreContext: (await import("react")).createContext<RootStore | undefined>(undefined),
}));
vi.mock("@nerve/i18n", () => import("@/lib/fake-i18n-values"));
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
vi.mock("@/components/issues/issue-detail/issue-activity", () => ({ IssueActivity: () => null }));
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
  session.state = { loginId: "images" };
  toasts.length = 0;
  tab = await leavingTab();
});
afterEach(async () => {
  await closeTab();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

type Text = "title" | "description";
const write = { title: () => tab.typeTitle("Mine"), description: () => tab.typeBody("Mine ") };
const refuse = async (call: Call, status = 500, code = "internal_error") => {
  await act(async () => call.answer(problem(status, code)));
  await settled();
};
const said = (text: Text, message = "errors.internal_error") => ({
  type: "error",
  title: `content_files.input.not_saved.${text} ${tab.project.identifier}-${tab.issue.sequence_id}`,
  message,
});
/** What the detail says of a save that was refused while it is shown. */
const saidThere = { type: "error", title: "toast.error", message: "errors.internal_error" };

describe.each<[string, () => Promise<unknown>, () => Promise<unknown>]>([
  ["its page, by Back", () => open("detail"), () => go(-1)],
  ["its peek, by Escape", () => open("peek"), () => closings.Escape()],
  ["its peek, by a press outside", () => open("peek"), () => closings["a press outside"]()],
  ["its intake, by a navigation", () => open("intake"), () => go(NEXT)],
  ["its notification, for the next one's, of the same work item", () => openPreview("peek"), showSecond],
])("the user has left %s", (_what, enter, leave) => {
  it.each(["title", "description"] as const)("and hears that its last %s was refused", async (text) => {
    await enter();
    const { held } = heldTexts();
    await write[text]();
    await leave();
    expect([asked(), held.length, toasts]).toEqual([false, 1, []]);
    await refuse(held[0]!);
    expect(toasts).toEqual([said(text)]);
  });
});

describe("the last save of a work item that the user has left", () => {
  /** The user types a title, and leaves before nerve has answered it. */
  const leaveWithTitle = async () => {
    await open("detail");
    const texts = heldTexts();
    await write.title();
    await go(-1);
    expect(texts.held).toHaveLength(1);
    return texts;
  };
  it.each<[string, (texts: Awaited<ReturnType<typeof leaveWithTitle>>) => Promise<unknown>]>([
    ["nerve stores it", ({ held, answer }) => answer(held[0]!)],
    [
      "another tab has changed the session since",
      async ({ held }) => {
        session.state = { loginId: "another's" };
        await refuse(held[0]!);
      },
    ],
    [
      "the session has ended since",
      async ({ held }) => {
        await act(async () => tab.app.dispose());
        await refuse(held[0]!);
      },
    ],
    [
      "the work item is deleted by then",
      async ({ held }) => {
        const { issues, permissionReads } = tab.app.issue;
        const gone = { id: tab.issue.id, beforeSnapshot: { kind: "unknown" as const }, after: null };
        await act(async () => issues.confirmChange(gone, permissionReads.capture()));
        await refuse(held[0]!, 404, "issue.not_found");
      },
    ],
    [
      "its project is no longer the user's",
      async ({ held }) => {
        const { respond } = tab.nerve;
        tab.nerve.respond = undefined;
        await act(async () => loadProjects(tab.nerve, tab.app.projectRoot.project, tab.workspace, []));
        tab.nerve.respond = respond;
        await refuse(held[0]!, 403, "forbidden");
      },
    ],
  ])("is not spoken of when %s", async (_how, settle) => {
    await settle(await leaveWithTitle());
    await settled();
    expect([at(), toasts]).toEqual([BEFORE, []]);
  });

  /** A title is on its way as the user types on and leaves: the last one waits for its turn. */
  const leaveWithTwo = async () => {
    await open("detail");
    const texts = heldTexts();
    await tab.typeTitle("Mine");
    await tab.debounce();
    await tab.typeTitle("Mine too");
    await go(-1);
    expect(texts.held.map((call) => call.body)).toEqual([{ name: "Mine" }]);
    return texts;
  };
  it("alone tells: an earlier one refused is not spoken of, once the last is stored", async () => {
    const { held, answer } = await leaveWithTwo();
    await refuse(held[0]!);
    expect([held.at(-1)!.body, toasts]).toEqual([{ name: "Mine too" }, []]);
    await answer(held[1]!);
    await settled();
    expect(toasts).toEqual([]);
  });
  it.each<[string, (texts: Awaited<ReturnType<typeof leaveWithTwo>>) => Promise<unknown>]>([
    ["stored", ({ held, answer }) => answer(held[0]!)],
    ["refused too", ({ held }) => refuse(held[0]!)],
  ])("is spoken of once when it is refused, an earlier one %s", async (_how, first) => {
    const texts = await leaveWithTwo();
    await first(texts);
    await settled();
    expect(toasts).toEqual([]);
    await refuse(texts.held[1]!);
    expect(toasts).toEqual([said("title")]);
  });

  it("is told of each text by itself", async () => {
    await open("detail");
    const { held } = heldTexts();
    await write.title();
    await write.description();
    await go(-1);
    await refuse(held[0]!);
    await refuse(held[1]!, 409, "issue.archived");
    expect(held.map((call) => Object.keys(call.body as object))).toEqual([["name"], ["description_html"]]);
    expect(toasts).toEqual([said("title"), said("description", "errors.issue_archived")]);
  });

  it("is spoken of when the user is back by then: the detail shown knows nothing of it", async () => {
    const { held } = await leaveWithTitle();
    await go(HERE);
    await vi.waitFor(() => expect(tab.titleField()?.value).toBe(tab.issue.name));
    await refuse(held[0]!);
    expect(toasts).toEqual([said("title")]);
  });
});

describe("a save refused while its work item is shown", () => {
  const save = async () => {
    await open("detail");
    const { held } = heldTexts();
    await write.title();
    await tab.debounce();
    return held;
  };
  it("is the detail's to tell, and is not told again as the user leaves", async () => {
    const held = await save();
    await refuse(held[0]!);
    expect(toasts).toEqual([saidThere]);
    await go(-1);
    await discard();
    expect([at(), toasts]).toEqual([BEFORE, [saidThere]]);
  });
  it("is told once, by the detail, when a read of the work item has ended its input", async () => {
    const held = await save();
    tab.control.core = (call) => call.answer(problem(404, "issue.not_found"));
    await act(async () => void tab.app.issue.issues.refreshAuthoritative(tab.issue.id).catch(() => undefined));
    await settled();
    expect(tab.titleField()).toBeNull();
    await refuse(held[0]!);
    expect(toasts).toEqual([saidThere]);
  });
});
