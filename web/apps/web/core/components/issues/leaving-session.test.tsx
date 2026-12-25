// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
// Signing out of a workspace with a work item open: what is on its way to nerve is waited for, and what only the user
// can save is asked about first, by each of the three places that sign out. The menus, the palette's dialog, the layout
// and the details are real (fake-leaving.tsx). How long a save is waited for, and what else may happen meanwhile:
// ../../hooks/use-sign-out.test.tsx.
import { act, useState, type ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { waitForPickerDOM } from "@/components/assets/fake-image-picker";
import { usePowerKAccountCommands } from "@/components/power-k/config/account-commands";
import type { TPowerKContext } from "@/components/power-k/core/types";
import { ProjectsAppPowerKModalWrapper } from "@/components/power-k/ui/modal/wrapper";
import { UserMenuRoot } from "@/components/workspace/sidebar/user-menu-root";
import { WorkspaceMenuRoot } from "@/components/workspace/sidebar/workspace-menu-root";
import { problem } from "@/lib/auth/fake-nerve";
import { heldChange } from "@/lib/auth/fake-tab";
import { toasts } from "@/lib/fake-toast";
import type { RootStore } from "@/store/root.store";
import {
  ACCOUNT,
  asked,
  at,
  closeTab,
  closings,
  composer,
  discard,
  edit,
  editing,
  enter,
  erase,
  go,
  heldComments,
  heldTexts,
  leavingTab,
  open,
  peeked,
  settled,
  stay,
  type,
  untilComments,
  ways,
  type LeavingTab,
} from "./fake-leaving";
const session = vi.hoisted(() => ({ signOut: vi.fn<() => Promise<void>>(), state: { loginId: "images" } }));
vi.mock("@/lib/auth/api-client", () => ({ tokenManager: session, publicClient: {} }));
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
vi.mock("@/components/navigation/top-navigation-root", () => ({
  TopNavigationRoot: () => (
    <>
      <WorkspaceMenuRoot />
      <UserMenuRoot />
    </>
  ),
}));
// The palette is on the pages below the layout, as these are.
vi.mock("@/components/common/modal/global", () => ({ GlobalModals: () => <Palette /> }));
vi.mock("@/components/editor/rich-text", () => import("@/components/editor/rich-text/editor-implementation"));
vi.mock("@/components/editor/lite-text", () => import("@/components/editor/lite-text/editor-implementation"));
vi.mock("@/components/assets/profile-image", () => ({ ProfileAvatar: () => null, ProfileImage: () => null }));
vi.mock("@/hooks/use-platform-os", () => ({ usePlatformOS: () => ({ isMobile: false }) }));
vi.mock("@/hooks/use-window-size", () => ({ default: () => [1024, 768] }));
vi.mock("@/components/issues/issue-detail/description-versions", () => ({ IssueDescriptionVersions: () => null }));
vi.mock("@/components/issues/issue-detail/issue-identifier", () => ({ IssueIdentifier: () => null }));
vi.mock("@/components/issues/issue-detail/reactions", () => ({ IssueReaction: () => null }));
vi.mock("@/components/issues/issue-detail/sidebar", () => ({ IssueDetailsSidebar: () => null }));
vi.mock("@/components/issues/issue-detail-widgets", () => ({ IssueDetailWidgets: () => null }));
vi.mock("@/components/issues/peek-overview/properties", () => ({ PeekOverviewProperties: () => null }));

/** The palette with the account's commands alone. */
function Palette() {
  const [isOpen, setIsOpen] = useState(false);
  const [command] = usePowerKAccountCommands();
  const onClose = () => setIsOpen(false);
  const context = {
    params: {},
    shouldShowContextBasedActions: false,
    setShouldShowContextBasedActions: () => {},
    setActiveCommand: () => {},
    closePalette: onClose,
  } as unknown as TPowerKContext;
  return (
    <>
      <button type="button" onClick={() => setIsOpen(true)}>
        palette
      </button>
      <ProjectsAppPowerKModalWrapper
        commandsListComponent={({ handleCommandSelect }) => (
          <button type="button" onClick={() => handleCommandSelect(command!)}>
            sign_out
          </button>
        )}
        context={context}
        isOpen={isOpen}
        onClose={onClose}
      />
    </>
  );
}

let tab: LeavingTab;
beforeEach(async () => {
  vi.useFakeTimers();
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  localStorage.clear();
  session.signOut.mockReset().mockResolvedValue(undefined);
  toasts.length = 0;
  tab = await leavingTab();
  // The page's route reads the activities; the peek reads them itself.
  await act(async () => void (await tab.app.issue.issueDetail.activity.fetchActivities("ws", "A", tab.issue.id)));
});
afterEach(async () => {
  await closeTab();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

const entry = () => [...document.querySelectorAll("button")].find(({ textContent }) => textContent === "sign_out");
/** Chooses the sign-out of what the control opens, which has the focus, as a press gives it. */
async function choose(control: HTMLButtonElement) {
  await act(async () => {
    control.focus();
    control.click();
  });
  await waitForPickerDOM(() => !!entry(), "the sign-out");
  await act(async () => entry()!.click());
  await settled();
}
const menus = () => [...document.querySelectorAll<HTMLButtonElement>('button[aria-haspopup="menu"]')];
const places = {
  "the workspace's menu": () => menus()[0]!,
  "the caller's menu": () => menus()[1]!,
  "the command palette": () => tab.button("palette"),
};
/** By the caller's menu, or elsewhere than in a workspace by what the page has for it. */
const signOut = async () => {
  if (!entry()) return choose(places["the caller's menu"]());
  await act(async () => entry()!.click());
  await settled();
};
const outs = () => session.signOut.mock.calls.length;
const openDetail = async (kind: "detail" | "peek" = "detail") => {
  await open(kind);
  await untilComments();
};

describe.each(Object.entries(places))("signing out by %s", (_place, control) => {
  it("asks first about a comment half written: it stays, the focus where it was, or is let go", async () => {
    await openDetail();
    await type(composer()!, "Mine");
    await choose(control());
    expect([asked(), outs()]).toEqual([true, 0]);
    await stay();
    expect([asked(), outs(), composer()!.textContent]).toEqual([false, 0, "Mine"]);
    expect(document.activeElement).toBe(control());
    await choose(control());
    await discard();
    expect([asked(), outs()]).toEqual([false, 1]);
  });
});

it("signs out once, and says so once, whichever of its places it is asked by while the logout is on its way", async () => {
  const logout = heldChange<void>();
  session.signOut.mockReturnValue(logout.sent);
  await openDetail();
  await choose(places["the workspace's menu"]());
  await choose(places["the caller's menu"]());
  await choose(places["the command palette"]());
  await act(async () => void (await vi.advanceTimersByTimeAsync(600)));
  expect([outs(), toasts]).toEqual([1, [{ type: "loading", title: "auth.sign_out.toast.signing_out" }]]);
  await act(async () => logout.answer());
  expect(toasts).toEqual([]);
});

describe("signing out with a work item open", () => {
  it.each<[string, () => Promise<unknown>]>([
    ["nothing", async () => {}],
    [
      "a title that nerve has",
      async () => {
        await tab.typeTitle("Mine");
        await tab.debounce();
      },
    ],
    ["blanks in the comment", () => type(composer()!, "   ")],
    [
      "a comment erased again",
      async () => {
        await type(composer()!, "Mine");
        await erase(composer()!, 4);
      },
    ],
    ["an edit of a comment, untouched", edit],
  ])("signs out at once with %s written", async (_what, write) => {
    await openDetail();
    await write();
    await signOut();
    expect([asked(), outs()]).toEqual([false, 1]);
  });

  it.each<[string, () => Promise<unknown>]>([
    [
      "a title that was refused",
      async () => {
        tab.control.patch = (call) => call.answer(problem(500, "internal"));
        await tab.typeTitle("Mine");
        await tab.debounce();
      },
    ],
    ["a title too long to send", () => tab.typeTitle("x".repeat(256))],
    [
      "a comment that was refused",
      async () => {
        tab.control.comment = (call) => call.answer(problem(422, "validation_failed"));
        await type(composer()!, "Mine");
        await enter(composer()!);
      },
    ],
    [
      "an edit of a comment",
      async () => {
        await edit();
        await type(editing()!, "Mine ");
      },
    ],
  ])("asks first about %s", async (_what, write) => {
    await openDetail();
    await write();
    await signOut();
    expect([asked(), outs()]).toEqual([true, 0]);
    await discard();
    expect([asked(), outs()]).toEqual([false, 1]);
  });

  it("waits until nerve has the last edit of the title, and asks nothing", async () => {
    await openDetail();
    const { held, answer } = heldTexts();
    await tab.typeTitle("Mine");
    await signOut();
    expect([asked(), outs()]).toEqual([false, 0]);
    await tab.debounce();
    expect([held.map((call) => call.body), outs()]).toEqual([[{ name: "Mine" }], 0]);
    await answer(held[0]!);
    await settled();
    expect([asked(), outs(), tab.canonical().name]).toEqual([false, 1, "Mine"]);
  });

  // The press on the menu takes the focus from the title, which ends the composition with what it has.
  it("waits until nerve has the title that an input method was spelling, and asks nothing", async () => {
    await openDetail();
    const { held, answer } = heldTexts();
    const compose = (event: "compositionstart" | "compositionend") =>
      act(async () => void tab.titleField()!.dispatchEvent(new CompositionEvent(event, { bubbles: true })));
    await compose("compositionstart");
    await tab.typeTitle("ni hao");
    await act(async () => vi.advanceTimersByTimeAsync(5000));
    expect(held).toEqual([]);
    await compose("compositionend");
    await signOut();
    expect([asked(), outs()]).toEqual([false, 0]);
    await tab.debounce();
    expect([held.map((call) => call.body), outs()]).toEqual([[{ name: "ni hao" }], 0]);
    await answer(held[0]!);
    await settled();
    expect([asked(), outs(), tab.canonical().name]).toEqual([false, 1, "ni hao"]);
  });

  it("goes on waiting as the user closes its peek, which sends the last edit", async () => {
    await openDetail("peek");
    const { held, answer } = heldTexts();
    await tab.typeTitle("Mine");
    await choose(places["the command palette"]());
    expect([held.length, asked(), outs()]).toEqual([0, false, 0]);
    await closings["a press outside"]();
    expect([held.length, asked(), outs()]).toEqual([1, false, 0]);
    await answer(held[0]!);
    await settled();
    expect([asked(), outs(), tab.canonical().name]).toEqual([false, 1, "Mine"]);
  });

  it("asks about the last edit of the title once nerve refuses it", async () => {
    await openDetail();
    const { held } = heldTexts();
    await tab.typeTitle("Mine");
    await signOut();
    await tab.debounce();
    await act(async () => held[0]!.answer(problem(500, "internal")));
    await settled();
    expect([asked(), outs()]).toEqual([true, 0]);
    await stay();
    expect(tab.titleField()!.value).toBe("Mine");
  });

  it.each([
    ...ways,
    ["a navigation to another workspace", () => go("/another/drafts"), "/another/drafts"],
    ["a navigation out of the workspaces", () => go(ACCOUNT), ACCOUNT],
  ] as const)("is given up as the user goes to another page by %s while it waits for a save", async (_, way, there) => {
    await openDetail();
    const { held, answer } = heldTexts();
    await tab.typeTitle("Mine");
    await signOut();
    await way();
    expect([asked(), at(), held.length]).toEqual([false, there, 1]);
    await answer(held[0]!);
    await settled();
    expect([outs(), tab.canonical().name]).toEqual([0, "Mine"]);
    await signOut();
    expect(outs(), "asked for there").toBe(1);
  });

  /** The user sends a comment, which nerve does not answer before the test does. */
  const sendComment = async () => {
    const comments = heldComments();
    await type(composer()!, "Mine");
    await enter(composer()!);
    await settled();
    return comments;
  };
  it("waits until nerve has the comment sent just before, and asks nothing", async () => {
    await openDetail();
    const { held, answer } = await sendComment();
    await signOut();
    expect([held.length, asked(), outs()]).toEqual([1, false, 0]);
    await answer(held[0]!);
    await settled();
    expect([asked(), outs()]).toEqual([false, 1]);
  });

  it("asks about the comment sent just before once nerve refuses it", async () => {
    await openDetail();
    const { held } = await sendComment();
    await signOut();
    await act(async () => held[0]!.answer(problem(500, "internal")));
    await settled();
    expect([asked(), outs()]).toEqual([true, 0]);
    await stay();
    expect(composer()!.textContent).toBe("Mine");
  });

  const editTitle = async () => {
    const texts = heldTexts();
    await tab.typeTitle("Mine");
    return texts;
  };
  describe.each([
    ["its last edit", "title", editTitle, { name: "Mine" }],
    ["a comment", "comment", sendComment, { comment_html: expect.stringContaining("Mine"), attachment_ids: [] }],
  ] as const)("whose peek has closed at the press on the menu, and sent %s", (_what, text, send, body) => {
    const signingOut = async () => {
      await openDetail("peek");
      const { held, answer } = await send();
      await closings["a press outside"]();
      expect([peeked(), held.map((call) => call.body)]).toEqual([false, [body]]);
      await signOut();
      expect([asked(), outs()]).toEqual([false, 0]);
      return { held, answer };
    };
    it("waits until nerve has it, and asks nothing", async () => {
      const { held, answer } = await signingOut();
      await answer(held[0]!);
      await settled();
      expect([asked(), outs(), toasts]).toEqual([false, 1, []]);
    });
    it("says that nerve refuses it, and signs out: staying would not bring it back", async () => {
      const { held } = await signingOut();
      await act(async () => held[0]!.answer(problem(500, "internal_error")));
      await settled();
      expect([asked(), outs(), toasts.map(({ title }) => title)]).toEqual([
        false,
        1,
        [`content_files.input.not_saved.${text}`],
      ]);
    });
  });
});
