// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { act } from "react";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { RootStore } from "@/store/root.store";
import { issueDetailOf } from "@/store/issue/fake-issues";
import { loadProjects, stateOf } from "@/store/project/fake-projects";
import { json, problem } from "@/lib/auth/fake-nerve";
import { until } from "@/lib/auth/fake-time";
import { toasts } from "@/lib/fake-toast";
import { issueSelectionTab } from "@/components/core/modals/fake-issue-selection";
import { IssueDetailQuickActions } from "../issue-detail/issue-detail-quick-actions";
import { IssueDetailHost } from "../detail-host";
import { useIssueOperations } from "../issue-detail/use-issue-operations";
import { ArchivedIssueQuickActions } from "../issue-layouts/quick-action-dropdowns/archived-issue";
import { IssueListCommandHost } from "../issue-layouts/command-host";
import { IssueView } from "./view";
import { openIssuePeek } from "./selection";
const bound = vi.hoisted(() => ({ app: undefined as RootStore | undefined, navigate: vi.fn() }));
vi.mock("@/hooks/store/store-context", async () => ({
  get rootStore() {
    return bound.app;
  },
  StoreContext: (await import("react")).createContext<RootStore | undefined>(undefined),
}));
vi.mock("@/lib/auth/api-client", () => ({ tokenManager: { state: { loginId: "one" } }, publicClient: {} }));
vi.mock("react-router", async (original) => ({
  ...(await original<typeof import("react-router")>()),
  useParams: () => ({ workspaceSlug: "ws", projectId: "A" }),
  useNavigate: () => bound.navigate,
}));
vi.mock("@nerve/i18n", () => import("@/lib/fake-i18n"));
vi.mock("@nerve/propel/toast", () => import("@/lib/fake-toast"));
// Leave the actual view -> header -> menu -> factory -> operation chain intact; omit unrelated content loads.
vi.mock("../issue-detail/issue-activity", () => ({ IssueActivity: () => null }));
// Keep real widget action buttons and their dialogs; unrelated resource sections do not affect the mode controls.
vi.mock("../issue-detail-widgets/issue-detail-widget-collapsibles", () => ({
  IssueDetailWidgetCollapsibles: () => null,
}));
vi.mock("./issue-detail", () => ({ PeekOverviewIssueDetails: () => null }));
vi.mock("./properties", () => ({ PeekOverviewProperties: () => null }));
let tab: Awaited<ReturnType<typeof issueSelectionTab>>;
const restored = (id = "old") => ({ ...issueDetailOf(id), archived_at: null, updated_at: "2026-10-30T00:01:00Z" });
const archived = (id = "old") => ({ ...issueDetailOf(id), archived_at: "2026-10-29T00:00:00Z" });
const writes = () => tab.nerve.calls.filter((call) => call.method === "POST");
beforeEach(async () => {
  tab = await issueSelectionTab();
  bound.app = tab.app;
  toasts.length = 0;
  bound.navigate.mockReset();
  for (const id of ["old", "next"]) tab.app.issue.issues.acceptRead(archived(id), tab.app.issue.captureRead());
});
afterEach(async () => tab.close());
function Peek({
  id,
  isArchived = true,
  embed = true,
  disabled = false,
}: {
  id: string;
  isArchived?: boolean;
  embed?: boolean;
  disabled?: boolean;
}) {
  const operations = useIssueOperations("ws", "A", id);
  return (
    <IssueDetailHost workspaceSlug="ws" projectId="A" issueId={id}>
      <IssueView
        workspaceSlug="ws"
        projectId="A"
        issueId={id}
        retry={async () => {}}
        is_archived={isArchived}
        issueOperations={operations}
        embedIssue={embed}
        disabled={disabled}
      />
    </IssueDetailHost>
  );
}
async function render(id = "old", kind: "peek" | "archived" | "detail" = "peek") {
  openIssuePeek(tab.app.issue.issueDetail, { workspaceSlug: "ws", projectId: "A", issueId: id, isArchived: true });
  await tab.render(
    <MemoryRouter>
      {kind === "detail" ? (
        <IssueDetailQuickActions workspaceSlug="ws" projectId="A" issueId={id} />
      ) : kind === "peek" ? (
        <Peek key={id} id={id} />
      ) : (
        <IssueListCommandHost>
          <ArchivedIssueQuickActions
            issue={archived(id)}
            parentRef={{ current: null }}
            handleDelete={async () => {}}
            handleRestore={async () => {
              await tab.app.issue.archivedIssues.restoreIssue("ws", "A", id);
            }}
          />
        </IssueListCommandHost>
      )}
    </MemoryRouter>
  );
}
async function restore() {
  await act(async () => document.querySelector<HTMLButtonElement>("[data-main-menu] > button")!.click());
  const item = [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')].find(
    (option) => option.textContent === "common.actions.restore" && !option.closest("[inert]")
  )!;
  expect(item).toBeDefined();
  await act(async () => item.click());
  await until(() => writes().length === 1, "restore POST");
  expect(writes()[0]!.path).toBe("/api/v0/issues/old/unarchive");
}
it.each(["peek", "archived", "detail"] as const)(
  "%s restore refusal shows exactly one native reason and remains archived",
  async (kind) => {
    await render("old", kind);
    await restore();
    await act(async () => writes()[0]!.answer(problem(403, "forbidden")));
    expect(toasts).toEqual([expect.objectContaining({ type: "error", message: "errors.forbidden" })]);
    expect(tab.app.issue.issues.getIssueById("old")?.archived_at).not.toBeNull();
    if (kind === "peek") expect(tab.app.issue.issueDetail.peekIssue?.issueId).toBe("old");
  }
);
it.each(["peek", "archived", "detail"] as const)("%s restore confirms with exactly one success", async (kind) => {
  await render("old", kind);
  await restore();
  expect(toasts).toEqual([]);
  await act(async () => writes()[0]!.answer(json(200, restored())));
  expect(toasts).toEqual([expect.objectContaining({ type: "success", message: "issue.restore.success.message" })]);
  expect(tab.app.issue.issues.getIssueById("old")?.archived_at).toBeNull();
  if (kind === "peek") expect(tab.app.issue.issueDetail.peekIssue).toBeUndefined();
});
it.each(["peek", "archived", "detail"] as const)("%s old restore cannot report after host unmount", async (kind) => {
  await render("old", kind);
  await restore();
  await tab.render(null);
  await act(async () => writes()[0]!.answer(json(200, restored())));
  expect(toasts).toEqual([]);
  expect(bound.navigate).not.toHaveBeenCalled();
});
it.each(["replace", "unmount", "permission ABA"] as const)("old restore cannot report after %s", async (end) => {
  await render();
  await restore();
  if (end === "replace") await render("next");
  else if (end === "unmount") await tab.render(null);
  else
    await act(async () => {
      await loadProjects(tab.nerve, tab.app.projectRoot.project, tab.workspace, []);
      await loadProjects(tab.nerve, tab.app.projectRoot.project, tab.workspace, [tab.project]);
    });
  await act(async () => writes()[0]!.answer(json(200, restored())));
  expect(toasts).toEqual([]);
  if (end === "replace") expect(tab.app.issue.issueDetail.peekIssue?.issueId).toBe("next");
});

it("the archive layout cannot report an old restore after its project permission leaves and returns", async () => {
  await render("old", "archived");
  await restore();
  await act(async () => {
    await loadProjects(tab.nerve, tab.app.projectRoot.project, tab.workspace, []);
    await loadProjects(tab.nerve, tab.app.projectRoot.project, tab.workspace, [tab.project]);
  });
  await act(async () => writes()[0]!.answer(json(200, restored())));
  expect(toasts).toEqual([]);
  expect(bound.navigate).not.toHaveBeenCalled();
});

it.each([false, true])(
  "actual peek archive has one outcome and closes only on confirmation (refused=%s)",
  async (refused) => {
    tab.app.issue.issues.acceptRead(issueDetailOf("old"), tab.app.issue.captureRead());
    tab.nerve.respond = (call) => {
      if (call.path.endsWith("/states"))
        call.answer(json(200, { data: [stateOf(tab.project, "Done", "completed", 1, { id: "state" })] }));
    };
    await tab.app.state.fetchProjectStates("A");
    openIssuePeek(tab.app.issue.issueDetail, { workspaceSlug: "ws", projectId: "A", issueId: "old" });
    await tab.render(
      <MemoryRouter>
        <Peek id="old" isArchived={false} />
      </MemoryRouter>
    );
    await act(async () => document.querySelector<HTMLButtonElement>("[data-main-menu] > button")!.click());
    const archive = [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')].find(
      (item) => item.textContent === "common.actions.archive" && !item.closest("[inert]")
    );
    expect(archive).toBeDefined();
    await act(async () => archive!.click());
    const confirm = [...document.querySelectorAll<HTMLButtonElement>('[role="dialog"] button')].find(
      (b) => b.textContent === "common.archive"
    );
    expect(confirm).toBeDefined();
    await act(async () => confirm!.click());
    await until(() => writes().length === 1, "archive POST");
    expect(writes()[0]!.path).toBe("/api/v0/issues/old/archive");
    await act(async () =>
      writes()[0]!.answer(
        refused
          ? problem(422, "issue.not_archivable")
          : json(200, { ...archived(), updated_at: "2026-10-31T00:00:00Z" })
      )
    );
    expect(toasts).toEqual([
      expect.objectContaining({
        type: refused ? "error" : "success",
        message: refused ? "errors.issue_not_archivable" : "issue.archive.success.message",
      }),
    ]);
    expect(tab.app.issue.issueDetail.peekIssue?.issueId).toBe(refused ? "old" : undefined);
  }
);

for (const layout of ["side_peek", "modal", "full_screen"] as const) {
  it.each(["archived", "guest", "editable"])(`R07 ${layout} keeps widget writes unavailable for %s`, async (mode) => {
    if (mode === "guest")
      await loadProjects(tab.nerve, tab.app.projectRoot.project, tab.workspace, [
        { ...tab.project, member_role: 5, guest_view_all_features: true },
      ]);
    tab.app.issue.issues.acceptRead(
      mode === "archived" ? archived() : issueDetailOf("old"),
      tab.app.issue.captureRead()
    );
    openIssuePeek(tab.app.issue.issueDetail, {
      workspaceSlug: "ws",
      projectId: "A",
      issueId: "old",
      isArchived: mode === "archived",
    });
    await tab.render(
      <MemoryRouter>
        <Peek id="old" isArchived={mode === "archived"} disabled={mode === "guest"} embed={false} />
      </MemoryRouter>
    );
    if (layout !== "side_peek") {
      const trigger = document.querySelector<HTMLButtonElement>('button[aria-haspopup="listbox"]')!;
      expect(trigger).not.toBeNull();
      await act(async () => trigger.click());
      const option = [...document.querySelectorAll<HTMLElement>('[role="option"]')].find((item) =>
        item.textContent?.includes(`common.${layout}`)
      )!;
      expect(option).toBeDefined();
      await act(async () => option.click());
      expect(document.querySelector('[role="listbox"]')).toBeNull();
    }
    const actions = [...document.querySelectorAll<HTMLButtonElement>("button")].filter((button) =>
      ["issue.add.sub_issue", "issue.add.relation", "issue.add.link"].includes(button.textContent ?? "")
    );
    if (mode === "editable") {
      expect(actions).toHaveLength(3);
      await act(async () => actions.find((button) => button.textContent === "issue.add.link")!.click());
      expect(document.querySelector('[role="dialog"]')?.textContent).toContain("common.add_link");
      expect(document.querySelector('input[id="url"]')).not.toBeNull();
    } else {
      expect(actions).toHaveLength(0);
      expect(document.querySelector('[role="dialog"]')).toBeNull();
    }
    expect(tab.nerve.calls.filter((call) => call.method !== "GET")).toEqual([]);
  });
}
