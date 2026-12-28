// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { act } from "react";
import { SWRConfig, unstable_serialize } from "swr";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { draw, host, settle } from "@/lib/fake-dom";
import { until } from "@/lib/auth/fake-time";
import { refusal } from "@/lib/fake-refusal";
import { toasts } from "@/lib/fake-toast";
import type { TPeekIssue } from "@/store/issue/issue-details/root.store";
import type { RootStore } from "@/store/root.store";
import type { NotificationSelection } from "./page-state";
import { NotificationPageStateProvider, useNotificationPageState } from "./page-state";
import { NotificationsRoot } from "./root";

// The notifications page's preview (P4 spec 2.6, R12, re-93 I4): nothing selected, it says so; else it peeks at the
// selected notification's work item (IssuePeekOverview embedded, a stand-in here, scoped to the notification, which
// closes by clearing the selection), once the caller's role in its project is known. A project he does not hold (an
// archived one's) is read first (useProjectRead), the preview saying it is loading meanwhile; once nerve refuses that
// read, or gives no role in it, the selection is cleared and a toast says why: never a blank pane. An intake work item
// not accepted embeds the intake's detail (a stand-in; P5b's root.embed.test.tsx). Once the role is known, the preview
// reads the project's labels, which no project's pages around it read (P5b T9): the labels a work item holds show by
// their catalog. The page leaving clears the peek (W6). The caller's roles, the project's read, the labels' fetch, the
// work item's fetch, the peek and the embed are stand-ins'; SWR is real.

const fixture = vi.hoisted(() => {
  // the work items the stores hold, as the reads of the work item wrote them
  const canonical = new Map<string, unknown>();
  return {
    roles: new Set<string>(),
    reads: [] as { id: string; resolve: (project: unknown) => void; reject: (error: unknown) => void }[],
    // the projects whose labels were fetched, in order
    labelReads: [] as string[],
    // the intake row nerve answers for a work item, by its id: none (not in the intake) unless set
    intakes: new Map<string, unknown>(),
    canonical,
    detail: {
      peekIssue: undefined as TPeekIssue | undefined,
      setPeekIssue: (_: TPeekIssue | undefined) => {},
      rootIssueStore: {
        issues: { getIssueDetailById: (id: string) => canonical.get(id) },
      },
    },
  };
});
vi.mock("@nerve/i18n", () => import("@/lib/fake-i18n-values"));
vi.mock("@nerve/propel/empty-state", () => ({ EmptyStateCompact: () => <p data-empty-state /> }));
vi.mock("@/hooks/use-route-workspace", () => ({ useRouteWorkspace: () => ({ id: "id-acme", slug: "acme" }) }));
vi.mock("@/hooks/store/user", () => ({
  useUserPermissions: () => ({
    getProjectRoleByWorkspaceSlugAndProjectId: (slug: string, projectId?: string) =>
      slug === "acme" && projectId !== undefined && fixture.roles.has(projectId) ? 15 : undefined,
  }),
}));
vi.mock("@/hooks/store/use-project", () => ({
  useProject: () => ({
    fetchProject: (id: string) => new Promise((resolve, reject) => fixture.reads.push({ id, resolve, reject })),
  }),
}));
vi.mock("@/hooks/store/use-label", () => ({
  useLabel: () => ({ fetchProjectLabels: async (id: string) => void fixture.labelReads.push(id) }),
}));
vi.mock("@/hooks/store/use-issue-detail", () => ({ useIssueDetail: () => fixture.detail }));
vi.mock("@/components/issues/issue-detail/use-issue-operations", () => ({
  useIssueOperations: () => ({
    fetch: async (_ws: string, _project: string, id: string) =>
      void fixture.canonical.set(id, { id, intake: fixture.intakes.get(id) ?? null }),
  }),
}));
vi.mock("@/components/issues/peek-overview", () => ({
  IssuePeekOverview: (props: {
    hostScope: string;
    embedIssue?: boolean;
    embedRemoveCurrentNotification?: () => void;
  }) => (
    <section aria-label={props.hostScope} data-embed={String(props.embedIssue)}>
      <button type="button" onClick={props.embedRemoveCurrentNotification}>
        close
      </button>
    </section>
  ),
}));
vi.mock("@/components/intake/content", () => ({ IntakeContentRoot: () => <p data-triage /> }));

const held: { state: ReturnType<typeof useNotificationPageState> | undefined } = { state: undefined };
function Read() {
  held.state = useNotificationPageState();
  return null;
}

let cache: Map<string, unknown>;
beforeEach(() => {
  vi.useFakeTimers();
  fixture.roles = new Set(["p-web"]);
  fixture.reads = [];
  fixture.labelReads = [];
  fixture.intakes.clear();
  fixture.canonical.clear();
  const detail = fixture.detail;
  detail.peekIssue = undefined;
  detail.setPeekIssue = (peek) => (detail.peekIssue = peek);
  cache = new Map();
});

/** The stores, as far as they name the caller's permission. */
const app = {
  session: { permissionReads: { identity: () => "identity-1" } },
  workspaceRoot: { getWorkspaceBySlug: (slug: string) => ({ id: "id-acme", slug }) },
} as unknown as RootStore;
const render = () =>
  draw(
    <SWRConfig value={{ provider: () => cache as never }}>
      <NotificationPageStateProvider>
        <Read />
        <NotificationsRoot />
      </NotificationPageStateProvider>
    </SWRConfig>,
    app
  );
const select = (selection: NotificationSelection) => act(async () => held.state?.select(selection));
/** The peek's stand-in, inside the preview's region. */
const peek = () => host.querySelector<HTMLElement>("section[data-embed]");
const placeholder = () => host.querySelector('[role="status"]');
const emptyState = () => host.querySelector("[data-empty-state]");
const scopeOf = (selection: NotificationSelection) =>
  JSON.stringify(["notification", "acme", selection.notificationId]);
const peekOf = (selection: NotificationSelection) => ({
  workspaceSlug: "acme",
  projectId: selection.projectId,
  issueId: selection.issueId,
});
/** The read of the project the preview made, once it is out. */
async function projectRead(id: string) {
  await act(async () => until(() => fixture.reads.some((read) => read.id === id), "the project's read"));
  return fixture.reads.find((read) => read.id === id)!;
}

const one: NotificationSelection = { notificationId: "n-one", issueId: "i-web-1", projectId: "p-web" };
const two: NotificationSelection = { notificationId: "n-two", issueId: "i-web-2", projectId: "p-web" };
const archived: NotificationSelection = { notificationId: "n-old", issueId: "i-old-1", projectId: "p-old" };

describe("NotificationsRoot, the preview", () => {
  it("is a region named the preview, whatever it shows: that nothing is selected, or the selected one's work item", async () => {
    await render();
    const region = () => host.querySelector('section[aria-label="notification.a11y.preview"]');
    expect(region()?.contains(emptyState())).toBe(true);
    await select(one);
    expect(region()?.contains(peek())).toBe(true);
  });

  it("says nothing is selected, and peeks at nothing", async () => {
    await render();
    expect(emptyState()).not.toBeNull();
    expect(peek()).toBeNull();
    expect(fixture.detail.peekIssue).toBeUndefined();
  });

  it("peeks at the selected notification's work item, embedded and scoped to the notification, reading no project", async () => {
    await render();
    await select(one);
    expect(peek()?.getAttribute("aria-label")).toBe(scopeOf(one));
    expect(peek()?.dataset.embed).toBe("true");
    expect(fixture.detail.peekIssue).toEqual(peekOf(one));
    expect(emptyState()).toBeNull();
    await settle();
    expect(fixture.reads).toEqual([]);
  });

  it("peeks at another notification's work item in place of the first", async () => {
    await render();
    await select(one);
    await select(two);
    expect(peek()?.getAttribute("aria-label")).toBe(scopeOf(two));
    expect(fixture.detail.peekIssue).toEqual(peekOf(two));
  });

  it("reads a project the caller holds no role in (an archived one's), saying it is loading meanwhile, then peeks", async () => {
    await render();
    await select(archived);
    const read = await projectRead("p-old");
    expect(placeholder()?.textContent).toContain("common.loading");
    expect(peek()).toBeNull();
    expect(fixture.detail.peekIssue).toBeUndefined();
    fixture.roles.add("p-old");
    read.resolve({ id: "p-old" });
    await settle();
    expect(placeholder()).toBeNull();
    expect(peek()?.getAttribute("aria-label")).toBe(scopeOf(archived));
    expect(fixture.detail.peekIssue).toEqual(peekOf(archived));
  });

  it("clears the selection and says why once nerve refuses the project's read, never a blank pane (re-93 I4)", async () => {
    await render();
    await select(archived);
    (await projectRead("p-old")).reject(refusal(404, "project.not_found"));
    await settle();
    expect(toasts).toEqual([{ type: "error", title: "toast.error", message: "errors.project_not_found" }]);
    expect(held.state?.selected).toBeUndefined();
    expect(emptyState()).not.toBeNull();
    expect(placeholder()).toBeNull();
  });

  it("judges the project by the read it makes: a refusal an earlier preview had is not this one's (whole-branch m1)", async () => {
    await render();
    await select(archived);
    (await projectRead("p-old")).reject(refusal(503, "service.unavailable"));
    await settle();
    expect(toasts).toHaveLength(1);
    expect(held.state?.selected).toBeUndefined();

    // nerve is reached again: selected once more, the preview waits for its own read, which gives the project
    await select(archived);
    await act(async () => until(() => fixture.reads.length === 2, "the second read of the project"));
    expect(toasts).toHaveLength(1);
    expect(placeholder()?.textContent).toContain("common.loading");
    fixture.roles.add("p-old");
    fixture.reads[1]?.resolve({ id: "p-old" });
    await settle();
    expect(toasts).toHaveLength(1);
    expect(held.state?.selected).toEqual(archived);
    expect(peek()?.getAttribute("aria-label")).toBe(scopeOf(archived));
    // one read of the project for each preview
    expect(fixture.reads).toHaveLength(2);
  });

  it("reads the project again when another read of it overtook its own, which then says nothing, and peeks", async () => {
    await render();
    await select(archived);
    (await projectRead("p-old")).resolve(undefined);
    await settle(3_000);
    expect(fixture.reads).toHaveLength(2);
    expect(placeholder()?.textContent).toContain("common.loading");
    fixture.roles.add("p-old");
    fixture.reads[1]?.resolve({ id: "p-old" });
    await settle(3_000);
    expect(peek()?.getAttribute("aria-label")).toBe(scopeOf(archived));
    expect(fixture.reads).toHaveLength(2);
  });

  it("reads the labels of the work item's project once the caller's role in it is known, by the project pages' key (P5b T9)", async () => {
    await render();
    await select(archived);
    const read = await projectRead("p-old");
    await settle();
    expect(fixture.labelReads).toEqual([]);
    fixture.roles.add("p-old");
    read.resolve({ id: "p-old" });
    await settle();
    expect(fixture.labelReads).toEqual(["p-old"]);
    // the key the project's pages read them by (use-project-fetch.ts), the session's login in it
    expect(cache.has(unstable_serialize(["PROJECT_LABELS", "x", "p-old"]))).toBe(true);
  });

  it("clears the selection and says why once nerve gives the project but no role in it (one the caller has left)", async () => {
    await render();
    await select(archived);
    (await projectRead("p-old")).resolve({ id: "p-old", member_role: null });
    await settle();
    expect(toasts).toEqual([{ type: "error", title: "toast.error", message: "errors.issue_not_found" }]);
    expect(held.state?.selected).toBeUndefined();
    expect(emptyState()).not.toBeNull();
  });

  it("embeds an intake work item's notification not accepted: the intake's detail, no peek", async () => {
    await render();
    const intake: NotificationSelection = { notificationId: "n-intake", issueId: "i-web-9", projectId: "p-web" };
    fixture.intakes.set("i-web-9", { status: "pending", snoozed_till: null, duplicate_to_id: null });
    await select(intake);
    await settle();
    expect(host.querySelector("[data-triage]")).not.toBeNull();
    expect(peek()).toBeNull();
  });

  it("clears the selection as the peek closes", async () => {
    await render();
    await select(one);
    await act(async () => peek()?.querySelector("button")?.click());
    expect(held.state?.selected).toBeUndefined();
    expect(emptyState()).not.toBeNull();
  });

  it("clears the peek as the page leaves (W6)", async () => {
    await render();
    await select(one);
    expect(fixture.detail.peekIssue).toEqual(peekOf(one));
    await draw(null);
    expect(fixture.detail.peekIssue).toBeUndefined();
  });
});
