// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import type { draggable, dropTargetForElements } from "@atlaskit/pragmatic-drag-and-drop/element/adapter";
import type { Input } from "@atlaskit/pragmatic-drag-and-drop/types";
import { MemoryRouter, Route, Routes, useNavigate, type NavigateFunction } from "react-router";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { ExtendedProjectSidebar } from "@/app/(all)/[workspaceSlug]/(projects)/extended-project-sidebar";
import { FakeNerve, json } from "@/lib/auth/fake-nerve";
import { until } from "@/lib/auth/fake-time";
import { StoreContext } from "@/hooks/store/store-context";
import { loadProjects, preferencesOf, projectOf } from "@/store/project/fake-projects";
import { RootStore } from "@/store/root.store";
import { loadWorkspaces, workspaceOf } from "@/store/workspace/fake-workspaces";
import { SidebarProjectsList } from "./projects-list";

// Dragging the projects of the caller's sidebar (M3 design 3.18). Each of its two lists may show a part of them: the
// sidebar's the first ten, unless he changed the limit, the extended one those its search finds. Under the last row a
// list shows, a project goes right after that row's, not past the last of them all. The sidebars, the stores and the
// hitbox are real, over a fake nerve that gives each move the place asked for; pragmatic-dnd's registrations are caught
// and played as it plays them, the browser's drag transport and the rows' boxes (each 40 high, at 0) alone replaced.

type Drag = Parameters<typeof draggable>[0];
type Drop = Parameters<typeof dropTargetForElements>[0];
const registered = vi.hoisted(() => ({ drags: new Map<Element, unknown>(), drops: new Map<Element, unknown>() }));
vi.mock("@atlaskit/pragmatic-drag-and-drop/element/adapter", async (original) => ({
  ...(await original<typeof import("@atlaskit/pragmatic-drag-and-drop/element/adapter")>()),
  draggable: (args: Drag) => {
    registered.drags.set(args.element, args);
    return () => registered.drags.delete(args.element);
  },
  dropTargetForElements: (args: Drop) => {
    registered.drops.set(args.element, args);
    return () => registered.drops.delete(args.element);
  },
}));
vi.mock("@/hooks/store/store-context", async () => ({
  StoreContext: (await import("react")).createContext<RootStore | undefined>(undefined),
}));
vi.mock("@/lib/auth/api-client", () => ({ tokenManager: { state: { loginId: "one" } }, publicClient: {} }));
vi.mock("@/lib/auth/use-session", () => ({ useSession: () => ({ status: "signed-in", loginId: "one" }) }));
vi.mock("@nerve/i18n", () => import("@/lib/fake-i18n"));
vi.mock("@nerve/propel/toast", () => import("@/lib/fake-toast"));

const acme = workspaceOf("acme");
/** The caller's projects, by their place in his sidebar: twelve, of which the second, the fifth and the eighth are apps. */
const twelve = Array.from({ length: 12 }, (_, i) =>
  projectOf(`P${i + 1}`, acme.id, {
    name: `${[2, 5, 8].includes(i + 1) ? "App" : "Site"} ${i + 1}`,
    sort_order: 10_000 * (i + 1),
  })
);

let go: NavigateFunction;
/** Where the page is, under the sidebars' route, as the app's pages are. */
function Address() {
  go = useNavigate();
  return null;
}

let nerve: FakeNerve, app: RootStore, host: HTMLDivElement, root: Root;
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
beforeEach(async () => {
  vi.useFakeTimers();
  vi.spyOn(Element.prototype, "getAnimations").mockReturnValue([]);
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockReturnValue(new DOMRect(0, 0, 200, 40));
  nerve = new FakeNerve();
  app = new RootStore(nerve.client());
  await loadWorkspaces(nerve, app.workspaceRoot, [acme]);
  await loadProjects(nerve, app.projectRoot.project, acme, twelve);
  app.router.setQuery({ workspaceSlug: acme.slug });
  nerve.calls.length = 0;
  nerve.respond = (call) => {
    if (call.method === "PATCH") call.answer(json(200, preferencesOf(call.body as { sort_order: number })));
  };
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  await act(async () =>
    root.render(
      <StoreContext.Provider value={app}>
        <MemoryRouter initialEntries={["/acme/drafts"]}>
          <Routes>
            <Route
              path="/:workspaceSlug"
              element={
                <>
                  <Address />
                  <nav aria-label="the sidebar">
                    <SidebarProjectsList />
                  </nav>
                  <nav aria-label="the extended sidebar">
                    <ExtendedProjectSidebar />
                  </nav>
                </>
              }
            >
              <Route path="projects/:projectId/issues" />
              <Route path="*" />
            </Route>
          </Routes>
        </MemoryRouter>
      </StoreContext.Provider>
    )
  );
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  app.dispose();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

type List = "the sidebar" | "the extended sidebar";
const rowsOf = (list: List) => [
  ...host.querySelector(`[aria-label="${list}"]`)!.querySelectorAll<HTMLElement>('[id$="-JOINED"]'),
];
/** The projects a list shows, in its order, each by the number it is named by. */
const shownIn = (list: List) => rowsOf(list).map((row) => Number(/\d+/.exec(row.textContent ?? "")?.[0]));
/** The row of a project in a list, by the number it is named by. */
const rowOf = (list: List, number: number) => rowsOf(list)[shownIn(list).indexOf(number)]!;

/** Drops the project from, taken by its row, on the bottom quarter of the row onto, as pragmatic-dnd does. */
async function dropUnder(from: HTMLElement, onto: HTMLElement) {
  const input = { clientX: 50, clientY: 38, pageX: 50, pageY: 38 } as Input;
  const data = (registered.drags.get(from) as Drag).getInitialData!({ element: from, dragHandle: null, input });
  const source = { element: from, dragHandle: null, data };
  const target = registered.drops.get(onto) as Drop;
  const feedback = { input, source, element: onto };
  expect(target.canDrop!(feedback)).toBe(true);
  const self = {
    element: onto,
    data: target.getData!(feedback),
    dropEffect: "move" as const,
    isActiveDueToStickiness: false,
  };
  const over = { input, dropTargets: [self] };
  const location = { initial: over, current: over, previous: { dropTargets: [] } };
  await act(async () => target.onDrag!({ source, self, location }));
  await act(async () => target.onDrop!({ source, self, location }));
  await act(async () => until(() => nerve.calls.length === 1, "the move"));
}

it("puts a project dropped under the last of the ten the sidebar shows right after it, so that it stays shown", async () => {
  expect(shownIn("the sidebar")).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  await dropUnder(rowOf("the sidebar", 3), rowOf("the sidebar", 10));
  expect(nerve.calls[0]!.body).toEqual({ sort_order: 105_000 });
  expect(shownIn("the sidebar")).toEqual([1, 2, 4, 5, 6, 7, 8, 9, 10, 3]);
});

it("makes the last project of them all, dropped under the sidebar's tenth, the eleventh", async () => {
  await dropUnder(rowOf("the extended sidebar", 12), rowOf("the sidebar", 10));
  expect(shownIn("the extended sidebar")).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 12, 11]);
});

it("puts a project dropped under the last one the extended sidebar's search finds right after it", async () => {
  const search = host.querySelector<HTMLInputElement>('input[placeholder="search"]')!;
  const find = (query: string) =>
    act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(search, query);
      search.dispatchEvent(new Event("input", { bubbles: true }));
    });
  await find("app");
  expect(shownIn("the extended sidebar")).toEqual([2, 5, 8]);
  await dropUnder(rowOf("the extended sidebar", 2), rowOf("the extended sidebar", 8));
  await find("");
  expect(shownIn("the extended sidebar")).toEqual([1, 3, 4, 5, 6, 7, 8, 2, 9, 10, 11, 12]);
});

it("drags the rows as they are once the page has gone to one project and then to another", async () => {
  await act(async () => void go(`/acme/projects/${twelve[3]!.id}/issues`));
  await act(async () => void go(`/acme/projects/${twelve[6]!.id}/issues`));
  await dropUnder(rowOf("the sidebar", 3), rowOf("the sidebar", 10));
  expect(shownIn("the sidebar")).toEqual([1, 2, 4, 5, 6, 7, 8, 9, 10, 3]);
});
