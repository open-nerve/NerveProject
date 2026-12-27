// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
// What every page of work items shows as it opens, and asks nerve for: its own list, whatever the page between showed,
// with what it held when it was left. The pages' actions, the list's mount, SWR (one cache for the tab), the stores and
// HTTP are real; each page here draws the names of its rows alone.
import { act } from "react";
import { createRoot } from "react-dom/client";
import { observer } from "mobx-react";
import { SWRConfig } from "swr";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { IssueListOrder } from "@nerve/api-client";
import { EIssueFilterType } from "@nerve/constants";
import { EIssuesStoreType } from "@nerve/types";
import { StoreContext } from "@/hooks/store/store-context";
import { json } from "@/lib/auth/fake-nerve";
import { until } from "@/lib/auth/fake-time";
import { issueOf, issuePageOf, issueStoreTab } from "@/store/issue/fake-issues";
import { workspacePageId } from "@/store/issue/workspace/page-id";
import { loadProjects, preferencesOf, projectOf } from "@/store/project/fake-projects";
import type { RootStore } from "@/store/root.store";
import { useIssues } from "./store/use-issues";
import { useIssueListMount } from "./use-issue-list-mount";
import { useIssuesActions } from "./use-issues-actions";

const fixture = vi.hoisted(() => ({ params: {} as Record<string, string>, app: undefined as RootStore | undefined }));
vi.mock("react-router", () => ({ useParams: () => fixture.params }));
vi.mock("@/lib/auth/api-client", () => ({ tokenManager: { state: { loginId: "one" } }, publicClient: {} }));
vi.mock("@/lib/auth/use-session", () => ({ useSession: () => ({ status: "signed-in", loginId: "one" }) }));
vi.mock("@nerve/i18n", () => import("@/lib/fake-i18n"));
vi.mock("@nerve/propel/toast", () => import("@/lib/fake-toast"));
vi.mock("@/hooks/store/store-context", async () => ({
  StoreContext: (await import("react")).createContext<RootStore | undefined>(undefined),
  get rootStore() {
    return fixture.app;
  },
}));

type PageType = Exclude<EIssuesStoreType, EIssuesStoreType.WORKSPACE_DRAFT | EIssuesStoreType.DEFAULT>;
/** Every kind of page, by the route of one and of another. */
const PAGES: [PageType, Record<string, string>, Record<string, string>][] = [
  [EIssuesStoreType.PROJECT, { projectId: "A" }, { projectId: "B" }],
  [EIssuesStoreType.ARCHIVED, { projectId: "A" }, { projectId: "B" }],
  [EIssuesStoreType.CYCLE, { projectId: "A", cycleId: "c-1" }, { projectId: "A", cycleId: "c-2" }],
  [EIssuesStoreType.MODULE, { projectId: "A", moduleId: "m-1" }, { projectId: "A", moduleId: "m-2" }],
  [EIssuesStoreType.PROJECT_VIEW, { projectId: "A", viewId: "v-1" }, { projectId: "B", viewId: "v-2" }],
  [EIssuesStoreType.PROFILE, { userId: "u-1" }, { userId: "u-2" }],
  [EIssuesStoreType.GLOBAL, { globalViewId: "assigned" }, { globalViewId: "created" }],
];
const OPTIONS = { limit: 20 };

let tab: Awaited<ReturnType<typeof issueStoreTab>>;
let renderer: ReturnType<typeof createRoot>;
let host: HTMLDivElement;
let cache = new Map();
beforeEach(async () => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  vi.stubGlobal("localStorage", { getItem: () => null, setItem: () => {}, removeItem: () => {} });
  vi.useFakeTimers();
  tab = await issueStoreTab();
  fixture.app = tab.app;
  const projects = ["A", "B"].map((id) => projectOf(id, tab.workspace.id, { id }));
  await loadProjects(tab.nerve, tab.app.projectRoot.project, tab.workspace, projects);
  tab.nerve.calls.length = 0;
  host = document.createElement("div");
  renderer = createRoot(host);
  cache = new Map();
});
afterEach(async () => {
  await act(async () => renderer.unmount());
  tab.app.dispose();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const Page = observer(function Page({ type }: { type: PageType }) {
  const { selectIssues } = useIssuesActions(type);
  const { issues } = useIssues(type);
  useIssueListMount(type, tab.app.issue, selectIssues, OPTIONS, "assigned");
  return issues.getIssueIds()?.join(" ") ?? "nothing yet";
});
/** The page of the route, opened as a link would, with no time given to anything else. */
async function open(type: PageType, route: Record<string, string>) {
  fixture.params = { workspaceSlug: "ws", ...route };
  await act(async () =>
    renderer.render(
      <StoreContext.Provider value={tab.app}>
        <SWRConfig value={{ provider: () => cache }}>
          <Page type={type} />
        </SWRConfig>
      </StoreContext.Provider>
    )
  );
}
/** nerve answers the n-th read with a work item of the project. */
async function answer(n: number, id: string, project = "A") {
  await act(async () => until(() => tab.nerve.calls.length > n, `read ${n}`));
  await act(async () => tab.nerve.calls[n]!.answer(json(200, issuePageOf([issueOf(id, project)]))));
}
const quiet = () => act(async () => vi.advanceTimersByTimeAsync(100));

describe.each(PAGES)("%s's page, opened again after another", (type, one, other) => {
  it("shows what its list held at once, and asks nerve for it once", async () => {
    await open(type, one);
    await answer(0, "own");
    await open(type, other);
    await answer(1, "other", other.projectId);
    await quiet();
    await open(type, one);
    expect([host.textContent, tab.nerve.calls.length], "in the same turn").toEqual(["own", 3]);
    await quiet();
    expect(tab.nerve.calls[2]!.query).toEqual(tab.nerve.calls[0]!.query);
    expect(tab.nerve.calls).toHaveLength(3);
  });

  it("waits for its own list while its first read is still out, showing nothing of the other's", async () => {
    await open(type, one);
    await open(type, other);
    await answer(1, "other", other.projectId);
    expect(host.textContent).toBe("other");
    await open(type, one);
    expect(host.textContent).toBe("nothing yet");
    await answer(0, "own");
    await quiet();
    expect([host.textContent, tab.nerve.calls.length], "the first read, joined").toEqual(["own", 2]);
  });
});

describe.each<[PageType, Record<string, string>, Record<string, string>, (order_by: IssueListOrder) => Promise<void>]>([
  [
    EIssuesStoreType.PROJECT,
    { projectId: "A" },
    { projectId: "B" },
    async (order_by) => {
      const read = tab.app.issue.projectIssuesFilter.fetchFilters("ws", "A");
      const preferences = preferencesOf();
      preferences.display_filters.order_by = order_by;
      await until(() => tab.nerve.calls.at(-1)!.path.endsWith("/preferences"), "A's preferences");
      tab.nerve.calls.pop()!.answer(json(200, preferences));
      await read;
    },
  ],
  [
    EIssuesStoreType.GLOBAL,
    { globalViewId: "assigned" },
    { globalViewId: "created" },
    async (order_by) => {
      const { globalIssuesFilter } = tab.app.issue;
      const page = workspacePageId("ws", "assigned");
      await globalIssuesFilter.fetchFilters("ws", page);
      await globalIssuesFilter.updateFilters("ws", page, EIssueFilterType.DISPLAY_FILTERS, { order_by });
    },
  ],
])("%s's page, ordered otherwise while it is not open", (type, one, other, ordered) => {
  const orders = () => tab.nerve.calls.map(({ query }) => query.order_by);

  it("reads the list it has by now as it is opened again, though a read of the one before is out", async () => {
    await open(type, one);
    await open(type, other);
    await answer(1, "other", other.projectId);
    await act(() => ordered("sort_order"));
    await open(type, one);
    expect(host.textContent).toBe("nothing yet");
    expect(orders()).toEqual(["-created_at", "-created_at", "sort_order"]);
    await answer(2, "own");
    await answer(0, "before");
    await quiet();
    expect([host.textContent, tab.nerve.calls.length]).toEqual(["own", 3]);
  });

  it.each([
    ["", false],
    [", and one of a group of its own", true],
  ])("reads the list it had shown again, though a read of the one between is out%s", async (_, grouped) => {
    await open(type, one);
    await answer(0, "own");
    if (grouped) {
      const [list] = tab.app.issue.registeredLists;
      list!.markStale({ group: "" });
      await act(async () => void list!.refreshStale([{ group: "" }]));
      expect(tab.nerve.calls, "the group's read").toHaveLength(2);
    }
    await act(() => ordered("sort_order"));
    await open(type, other);
    await open(type, one);
    await open(type, other);
    await act(() => ordered("-created_at"));
    await open(type, one);
    expect(host.textContent, "at once").toBe("own");
    expect(orders().at(-1)).toBe("-created_at");
    await answer(orders().length - 1, "own-later");
    expect(host.textContent).toBe("own-later");
  });
});

it("opens no list any more once its session has ended", async () => {
  await open(EIssuesStoreType.PROJECT, { projectId: "A" });
  tab.app.dispose();
  await open(EIssuesStoreType.PROJECT, { projectId: "B" });
  await quiet();
  expect(tab.app.issue.projectIssues.currentList?.scope).toMatchObject({ projectID: "A" });
  expect(tab.nerve.calls).toHaveLength(1);
});
