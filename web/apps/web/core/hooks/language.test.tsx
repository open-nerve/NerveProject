// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
// What the hooks that say something give a component: the same each time it is drawn again, so that a memo or an effect
// made with it is not made again; and another once the page is in another language, so that it is. One given before that
// says the page's language too, as nerve may answer a change only after it. The texts are the real ones.
import { act, type ReactNode } from "react";
import { MemoryRouter } from "react-router";
import { SWRConfig } from "swr";
import { afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest";
import { initPromise, setLanguage, useTranslation } from "@nerve/i18n";
import type { TCommentsOperations } from "@nerve/types";
import type { RootStore } from "@/store/root.store";
import { issueCommentOf, issueDetailOf } from "@/store/issue/fake-issues";
import { problem } from "@/lib/auth/fake-nerve";
import { refusal } from "@/lib/fake-refusal";
import { toasts } from "@/lib/fake-toast";
import { clickSelection, issueSelectionTab } from "@/components/core/modals/fake-issue-selection";
import { CommentQuickActions } from "@/components/comments/quick-actions";
import { IssueDetailHost } from "@/components/issues/detail-host";
import { useIssueOperations } from "@/components/issues/issue-detail/use-issue-operations";
import { useLinkOperations } from "@/components/issues/issue-detail-widgets/links/helper";
import { useRelationOperations } from "@/components/issues/issue-detail-widgets/relations/helper";
import { useSubIssueOperations } from "@/components/issues/issue-detail-widgets/sub-issues/helper";
import { useRefusedChange } from "@/components/issues/use-late-refusal";
import { useCopyLink } from "./use-copy-link";
import { useJoinRefusalWarning, useRefusalMessage, useRefusalToast } from "./use-refusal-toast";

const bound = vi.hoisted(() => ({ app: undefined as RootStore | undefined }));
vi.mock("@/hooks/store/store-context", async () => ({
  get rootStore() {
    return bound.app;
  },
  StoreContext: (await import("react")).createContext<RootStore | undefined>(undefined),
}));
vi.mock("@/lib/auth/api-client", () => ({ tokenManager: { state: { loginId: "one" } }, publicClient: {} }));
vi.mock("@/lib/auth/use-session", () => ({ useSession: () => ({ status: "signed-in", loginId: "one" }) }));
vi.mock("@nerve/propel/toast", () => import("@/lib/fake-toast"));

beforeAll(async () => {
  await initPromise;
  // its texts are held from then on
  await setLanguage("zh-CN");
});
let tab: Awaited<ReturnType<typeof issueSelectionTab>>;
beforeEach(async () => {
  await setLanguage("en");
  tab = await issueSelectionTab();
  bound.app = tab.app;
  tab.app.issue.issues.acceptRead(issueDetailOf("x"), tab.app.issue.captureRead());
  Object.defineProperty(navigator, "clipboard", { value: { writeText: async () => {} }, configurable: true });
  toasts.length = 0;
});
afterEach(async () => {
  await tab.close();
  await setLanguage("en");
});

const draw = (page: ReactNode) =>
  tab.render(
    <SWRConfig value={{ provider: () => new Map() }}>
      <MemoryRouter>
        <IssueDetailHost workspaceSlug="ws" projectId="A" issueId="x" endsWith={() => true}>
          {page}
        </IssueDetailHost>
      </MemoryRouter>
    </SWRConfig>
  );
/** What the last toast says, once saying it is done. */
async function toasted(said: unknown) {
  await said;
  const { title, message } = toasts.at(-1)!;
  return `${title}. ${message}`;
}
const refused = refusal(403, "forbidden");
type Said = string | Promise<string>;
/** A hook, and what the page says by what it gives. */
const place = <T,>(hook: () => T, say: (given: T) => Said) => ({ hook, say: say as (given: unknown) => Said });
const places = {
  "a text": place(
    () => useTranslation().t,
    (t) => t("common.retry")
  ),
  "why nerve refused": place(useRefusalMessage, (message) => message(refused)),
  "a refusal's toast": place(useRefusalToast, (toast) => toasted(toast(refused))),
  "a drop nerve would refuse": place(useJoinRefusalWarning, (warn) => toasted(warn("unassignable"))),
  "a refused change": place(useRefusedChange, (change) => toasted(change("x", () => true)(refused))),
  "a copied link": place(useCopyLink, (copy) => toasted(copy("/ws", ""))),
  "a work item's commands": place(
    () => useIssueOperations("ws", "A", "x"),
    (operations) => toasted(operations.update("ws", "A", "x", { name: "" }).catch(() => undefined))
  ),
  // none of its links has been read
  "its links' commands": place(
    () => useLinkOperations("ws", "A", "x"),
    (links) => toasted(links.remove("link"))
  ),
  "its relations' commands": place(
    () => useRelationOperations("ws", "x"),
    (relations) => toasted(relations.copyLink("/ws"))
  ),
  "its sub-work items' commands": place(
    () => useSubIssueOperations("ws", "A", "x"),
    (subIssues) => toasted(subIssues.copyLink("/ws"))
  ),
};
const menuItems = () => [...document.querySelectorAll('[role="menuitem"]')].map((item) => item.textContent);
const chinese = /\p{Script=Han}/u;

it.each(Object.entries(places))("%s: the same while the language is, another in another", async (_, { hook, say }) => {
  const given: unknown[] = [];
  function Place() {
    given.push(hook());
    return null;
  }
  tab.nerve.respond = (call) => call.answer(problem(403, "forbidden"));
  await draw(<Place />);
  await draw(<Place />);
  expect(given.length).toBeGreaterThan(1);
  expect(new Set(given).size).toBe(1);
  const [english] = given;
  expect(await act(async () => say(english))).not.toMatch(chinese);

  await act(async () => setLanguage("zh-CN"));
  const other = given.at(-1);
  expect(other).not.toBe(english);
  expect(await act(async () => say(other))).toMatch(chinese);
  // what was made with the first is out still
  expect(await act(async () => say(english))).toMatch(chinese);
});

it("an open menu made of texts follows the language", async () => {
  await draw(
    <CommentQuickActions
      activityOperations={{} as TCommentsOperations}
      comment={issueCommentOf("comment")}
      setEditMode={() => {}}
      showCopyLinkOption
      workspaceSlug="ws"
      projectId="A"
      displayName="Ada"
    />
  );
  await clickSelection("button");
  expect(menuItems()).toEqual(["Copy link"]);
  await act(async () => setLanguage("zh-CN"));
  expect(menuItems()).toEqual(["复制链接"]);
});
