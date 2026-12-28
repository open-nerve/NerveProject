// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FakeNerve } from "@/lib/auth/fake-nerve";
import { StoreContext } from "@/hooks/store/store-context";
import { labelOf, moduleOf, cycleOf, projectOf, stateOf } from "@/store/project/fake-projects";
import { RootStore } from "@/store/root.store";
import { WorkItemLabelSelectBase } from "@/components/issues/select/base";
import { ProjectFiltersSelection } from "@/components/project/dropdowns/filters";
import { ViewFiltersSelection } from "@/components/views/filters/filter-selection";
import { CycleDropdownBase } from "./cycle/base";
import { MemberDropdownBase } from "./member/base";
import { ModuleDropdownBase } from "./module/base";
import { PriorityDropdown } from "./priority";
import { ProjectDropdownBase } from "./project/base";
import { WorkItemStateDropdownBase } from "./state/base";

// Where the focus goes as a list with a search opens: into the search on a desktop, so that one may type at once; on a
// phone nowhere, for the keyboard that a focused field brings up would cover the list. The controls are the real ones.

const device = vi.hoisted(() => ({ isMobile: false }));
vi.mock("@/hooks/use-platform-os", () => ({ usePlatformOS: () => device }));
vi.mock("@/hooks/store/store-context", async () => ({
  StoreContext: (await import("react")).createContext<RootStore | undefined>(undefined),
}));
vi.mock("@/lib/auth/api-client", () => import("@/lib/auth/fake-tab"));
vi.mock("@nerve/i18n", () => import("@/lib/fake-i18n"));

const web = projectOf("WEB", "w");
const todo = stateOf(web, "Todo", "unstarted", 1);
const bug = labelOf(web, "Bug", 1);
const given = { buttonVariant: "border-with-text", onChange: () => {} } as const;
const nothing = () => undefined;

const lists: [name: string, control: () => ReactNode][] = [
  [
    "state",
    () => (
      <WorkItemStateDropdownBase
        {...given}
        getStateById={() => todo}
        getStatePercentageInGroup={nothing}
        projectId={web.id}
        stateIds={[todo.id]}
        value={null}
      />
    ),
  ],
  ["priority", () => <PriorityDropdown {...given} value="none" />],
  [
    "member",
    () => (
      <MemberDropdownBase {...given} getUserDetails={nothing} memberIds={["u-bob"]} multiple={false} value={null} />
    ),
  ],
  [
    "cycle",
    () => <CycleDropdownBase {...given} getCycleById={nothing} options={[cycleOf(web, "Sprint 1")]} value={null} />,
  ],
  [
    "module",
    () => <ModuleDropdownBase {...given} getModuleById={nothing} options={[moduleOf(web, "Core")]} value={[]} />,
  ],
  [
    "project",
    () => (
      <ProjectDropdownBase {...given} getProjectById={() => web} projectIds={[web.id]} multiple={false} value={null} />
    ),
  ],
  [
    "label",
    () => <WorkItemLabelSelectBase onChange={() => {}} getLabelById={() => bug} labelIds={[bug.id]} value={[]} />,
  ],
];
const panels: [name: string, panel: () => ReactNode][] = [
  [
    "projects",
    () => (
      <ProjectFiltersSelection
        displayFilters={{}}
        filters={{}}
        handleFiltersUpdate={() => {}}
        handleDisplayFiltersUpdate={() => {}}
        memberIds={[]}
      />
    ),
  ],
  [
    "views",
    () => (
      <ViewFiltersSelection
        filters={{ favorites: false, created_at: [], owned_by: [] }}
        onChange={() => {}}
        memberIds={[]}
      />
    ),
  ],
];

let app: RootStore, host: HTMLDivElement, root: Root;
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    }
  );
  vi.spyOn(Element.prototype, "getAnimations").mockReturnValue([]);
  app = new RootStore(new FakeNerve().client());
  host = document.body.appendChild(document.createElement("div"));
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  app.dispose();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

const settle = () => act(async () => void (await vi.advanceTimersByTimeAsync(50)));
async function render(content: ReactNode) {
  await act(async () =>
    root.render(
      <StoreContext.Provider value={app}>
        <MemoryRouter>{content}</MemoryRouter>
      </StoreContext.Provider>
    )
  );
  await settle();
}

describe.each([
  { on: "a desktop", isMobile: false },
  { on: "a phone", isMobile: true },
])("on $on", ({ isMobile }) => {
  beforeEach(() => {
    device.isMobile = isMobile;
  });

  it.each(lists)("the %s list opens with the focus where it should be, and offers what it has", async (_, control) => {
    await render(control());
    const button = host.querySelector("button")!;
    await act(async () => {
      button.focus();
      button.click();
    });
    await settle();
    const search = document.querySelector<HTMLInputElement>('input[role="combobox"]');
    expect(search).not.toBeNull();
    expect(document.activeElement === search).toBe(!isMobile);
    if (isMobile) expect(document.activeElement).toBe(button);
    expect(document.querySelectorAll('[role="option"]').length).toBeGreaterThan(0);
  });

  it.each(panels)("the filters of the %s open with the focus where it should be", async (_, panel) => {
    await render(panel());
    const search = host.querySelector<HTMLInputElement>('input[type="text"]');
    expect(search).not.toBeNull();
    expect(document.activeElement === search).toBe(!isMobile);
  });
});
