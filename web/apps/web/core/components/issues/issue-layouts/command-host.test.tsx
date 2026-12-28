// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
// The commands that a page's host gives its rows stay the same as the host is drawn again, so that no row is drawn again
// with it (roots/drawn-again.test.tsx). What they do is all the same done for the page as it is when they are asked for:
// its address, the caller's permission and its language by then. Each dialog has tests of its own; here it is a mark.
import { act } from "react";
import { MemoryRouter, useNavigate } from "react-router";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { RootStore } from "@/store/root.store";
import { issueOf } from "@/store/issue/fake-issues";
import { loadProjects } from "@/store/project/fake-projects";
import { toasts } from "@/lib/fake-toast";
import { issueSelectionTab } from "@/components/core/modals/fake-issue-selection";
import { IssueListCommandHost, useArchiveRequest, useRemovalFromViewRequest, useRestoreRequest } from "./command-host";

const page = vi.hoisted(() => ({
  app: undefined as RootStore | undefined,
  language: "en",
  /** Whoever shows a text, to be told of another language. */
  readers: new Set<() => void>(),
}));
vi.mock("@/hooks/store/store-context", async () => ({
  get rootStore() {
    return page.app;
  },
  StoreContext: (await import("react")).createContext<RootStore | undefined>(undefined),
}));
vi.mock("@/lib/auth/api-client", () => ({ tokenManager: { state: { loginId: "one" } }, publicClient: {} }));
vi.mock("@/lib/auth/use-session", () => ({ useSession: () => ({ status: "signed-in", loginId: "one" }) }));
vi.mock("react-router", async (original) => ({
  ...(await original<typeof import("react-router")>()),
  useParams: () => ({ workspaceSlug: "ws", projectId: "A" }),
}));
// A text is its key and the language the page is in by then; t is another in another language alone, as the app's is.
vi.mock("@nerve/i18n", async () => {
  const { useSyncExternalStore } = await import("react");
  const read = (reader: () => void) => {
    page.readers.add(reader);
    return () => void page.readers.delete(reader);
  };
  const of = () => (key: string) => `${page.language}:${key}`;
  const texts: Record<string, ReturnType<typeof of>> = { en: of(), "zh-CN": of() };
  return { useTranslation: () => ({ t: texts[useSyncExternalStore(read, () => page.language)] }) };
});
vi.mock("@nerve/propel/toast", () => import("@/lib/fake-toast"));
vi.mock("../archive-issue-modal", () => ({ ArchiveIssueModal: () => <div role="dialog" /> }));

/** What the row has been given, as it was last drawn. */
let row: ReturnType<typeof useRow>;
const useRow = () => ({
  restore: useRestoreRequest()!,
  removeFromView: useRemovalFromViewRequest()!,
  archive: useArchiveRequest()!,
  go: useNavigate(),
});
function Row() {
  row = useRow();
  return null;
}
let tab: Awaited<ReturnType<typeof issueSelectionTab>>;
/** The page, or the page drawn again. */
const draw = () =>
  tab.render(
    <MemoryRouter>
      <IssueListCommandHost>
        <Row />
      </IssueListCommandHost>
    </MemoryRouter>
  );
beforeEach(async () => {
  tab = await issueSelectionTab();
  page.app = tab.app;
  page.language = "en";
  toasts.length = 0;
  await draw();
});
afterEach(async () => tab.close());
const issue = issueOf("x");
const go = (to: string) => act(async () => row.go(to));
const dialog = () => document.querySelector('[role="dialog"]');

it("gives the same commands as it is drawn again with nothing changed", async () => {
  const { restore, removeFromView, archive } = row;
  await draw();
  expect([row.restore, row.removeFromView, row.archive]).toEqual([restore, removeFromView, archive]);
  expect(row.restore).toBe(restore);
  expect(row.removeFromView).toBe(removeFromView);
  expect(row.archive).toBe(archive);
});

it("sends a row's command once the page's address has changed, as before it", async () => {
  await go("/second");
  const sent = vi.fn(async () => {});
  await act(async () => row.restore(issue, sent));
  expect(sent).toHaveBeenCalledTimes(1);
  expect(toasts.at(-1)).toMatchObject({ type: "success", title: "en:issue.restore.success.title" });
  await act(async () => row.removeFromView(issue, sent, "cycle.left"));
  expect(sent).toHaveBeenCalledTimes(2);
  expect(toasts.at(-1)).toMatchObject({ type: "success", message: "en:cycle.left" });
});

it("asks a row's question once the page's address has changed, until it changes again", async () => {
  await go("/second");
  await act(async () => row.archive(issue, async () => {}));
  expect(dialog()).not.toBeNull();
  await go("/third");
  expect(dialog()).toBeNull();
});

it("says what a row's command has done in the language the page is in by then", async () => {
  await act(async () => {
    page.language = "zh-CN";
    for (const reader of page.readers) reader();
  });
  await act(async () => row.restore(issue, async () => {}));
  expect(toasts).toEqual([
    { type: "success", title: "zh-CN:issue.restore.success.title", message: "zh-CN:issue.restore.success.message" },
  ]);
});

it("sends a row's command once while it is out, and anew when the caller's permission has changed since", async () => {
  const sent = vi.fn(() => new Promise<void>(() => {}));
  const ask = () => act(async () => void row.restore(issue, sent));
  await ask();
  await ask();
  expect(sent).toHaveBeenCalledTimes(1);
  tab.nerve.respond = undefined;
  await act(async () =>
    loadProjects(tab.nerve, tab.app.projectRoot.project, tab.workspace, [{ ...tab.project, member_role: 20 }])
  );
  await ask();
  expect(sent).toHaveBeenCalledTimes(2);
});
