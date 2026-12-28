// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { act } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { RootStore } from "@/store/root.store";
import { json, noContent } from "@/lib/auth/fake-nerve";
import { toasts } from "@/lib/fake-toast";
import { issueDetailOf, issueLinkOf } from "@/store/issue/fake-issues";
import { clickSelection, issueSelectionTab } from "@/components/core/modals/fake-issue-selection";
import { IssueDetailHost } from "../../detail-host";
import { IssueLinksCollapsibleContent } from "./content";

vi.mock("@nerve/i18n", () => import("@/lib/fake-i18n"));
vi.mock("@nerve/propel/toast", () => import("@/lib/fake-toast"));
vi.mock("@/lib/auth/api-client", () => ({ tokenManager: { state: { loginId: "links" } }, publicClient: {} }));
vi.mock("@/hooks/store/store-context", async () => ({
  rootStore: undefined,
  StoreContext: (await import("react")).createContext<RootStore | undefined>(undefined),
}));
vi.mock("@/hooks/use-platform-os", () => ({ usePlatformOS: () => ({ isMobile: false }) }));

let tab: Awaited<ReturnType<typeof issueSelectionTab>>;
const kept = { ...issueLinkOf("kept"), url: "https://kept.test/", metadata: { title: null } };
const gone = { ...issueLinkOf("gone"), url: "https://gone.test/", metadata: { title: null } };
beforeEach(async () => {
  tab = await issueSelectionTab();
  tab.app.issue.issues.acceptRead(issueDetailOf("x"), tab.app.issue.captureRead());
  toasts.length = 0;
});
afterEach(async () => tab.close());

const shown = () => [...document.querySelectorAll("a")].map((link) => link.getAttribute("href"));

it("says a link is deleted once its work item is read again, with the other links in place all along", async () => {
  tab.nerve.respond = (call) => call.answer(json(200, { data: [kept, gone] }));
  await tab.app.issue.issueDetail.link.fetchLinks("ws", "A", "x");
  tab.nerve.respond = undefined;
  await tab.render(
    <IssueDetailHost workspaceSlug="ws" projectId="A" issueId="x">
      <IssueLinksCollapsibleContent workspaceSlug="ws" projectId="A" issueId="x" disabled={false} active />
    </IssueDetailHost>
  );
  const other = document.querySelector(`a[href="${kept.url}"]`);
  const menus = [...document.querySelectorAll<HTMLElement>('button[aria-haspopup="menu"]')];
  menus[1]!.id = "options";
  await clickSelection("#options");
  const remove = [...document.querySelectorAll('[role="menuitem"]')].find(
    (item) => item.textContent === "common.actions.delete"
  )!;
  await act(async () => (remove as HTMLElement).click());
  await act(async () => tab.nerve.to(`/api/v0/issue-links/${gone.id}`)[0]!.answer(noContent()));

  expect(shown(), "while the work item is read again").toEqual([kept.url]);
  expect(document.querySelector(`a[href="${kept.url}"]`)).toBe(other);
  expect(toasts).toHaveLength(0);
  await act(async () =>
    tab.nerve
      .to("/api/v0/issues/x")
      .at(-1)!
      .answer(json(200, issueDetailOf("x")))
  );
  await act(async () => vi.advanceTimersByTimeAsync(0));
  expect(toasts.map(({ message }) => message)).toEqual(["links.toasts.removed.message"]);
  expect(document.querySelector(`a[href="${kept.url}"]`)).toBe(other);
});
