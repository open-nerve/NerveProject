// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter, Route, Routes } from "react-router";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { Project } from "@nerve/api-client";
import { StoreContext } from "@/hooks/store/store-context";
import { FakeNerve, json, type Call } from "@/lib/auth/fake-nerve";
import { until } from "@/lib/auth/fake-time";
import { toasts } from "@/lib/fake-toast";
import { loadArchivedProjects, loadProjects, projectOf } from "@/store/project/fake-projects";
import { RootStore } from "@/store/root.store";
import { loadWorkspaces, workspaceOf } from "@/store/workspace/fake-workspaces";
import { ProjectCardList } from "./card-list";

// The dialogs the cards of the workspace's projects open (M3 design 3.4, 9.2): the list's, one of each for them all.
// Each is of the project whose card asked for it, by its menu's item or its own control, and stays until nerve has
// answered, though the answer takes the card out of the list. The stores are real, over a fake nerve; the pictures
// alone are not.

vi.mock("@/components/assets/project-cover", () => ({ ProjectCover: () => null }));
vi.mock("@/hooks/use-profile-image", () => import("@/lib/fake-profile-image"));
vi.mock("@/hooks/store/store-context", async () => ({
  StoreContext: (await import("react")).createContext<RootStore | undefined>(undefined),
}));
vi.mock("@/lib/auth/api-client", () => ({ tokenManager: { state: { loginId: "one" } }, publicClient: {} }));
vi.mock("@/lib/auth/use-session", () => ({ useSession: () => ({ status: "signed-in", loginId: "one" }) }));
vi.mock("@nerve/i18n", () => import("@/lib/fake-i18n-values"));
vi.mock("@nerve/propel/toast", () => import("@/lib/fake-toast"));

const acme = workspaceOf("acme", { role: 20 });
const ARCHIVED = "2026-10-02T09:00:00Z";
const open = [projectOf("SITE", acme.id, { member_role: null }), projectOf("DOCS", acme.id, { member_role: null })];
const archived = [
  projectOf("OLD", acme.id, { member_role: 20, archived_at: ARCHIVED }),
  projectOf("OLDER", acme.id, { member_role: 20, archived_at: ARCHIVED }),
];

let nerve: FakeNerve, app: RootStore, host: HTMLDivElement, root: Root;
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
beforeEach(async () => {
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
  toasts.length = 0;
  nerve = new FakeNerve();
  app = new RootStore(nerve.client());
  await loadWorkspaces(nerve, app.workspaceRoot, [acme]);
  await loadProjects(nerve, app.projectRoot.project, acme, open);
  await loadArchivedProjects(nerve, app.projectRoot.project, acme, archived);
  app.router.setQuery({ workspaceSlug: acme.slug });
  nerve.calls.length = 0;
  nerve.respond = () => {};
  host = document.createElement("div");
  document.body.append(host);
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

const settle = () => act(async () => vi.advanceTimersByTimeAsync(400));
/** The workspace's projects, or its archived ones. */
async function show(archives: boolean) {
  app.projectRoot.projectFilter.updateDisplayFilters(acme.slug, { archived_projects: archives });
  await act(async () =>
    root.render(
      <StoreContext.Provider value={app}>
        <MemoryRouter initialEntries={["/acme/projects"]}>
          <Routes>
            <Route path="/:workspaceSlug/projects" element={<ProjectCardList />} />
          </Routes>
        </MemoryRouter>
      </StoreContext.Provider>
    )
  );
}
const card = ({ name }: Project) => host.querySelector<HTMLElement>(`article[aria-label="${name}"]`);
const dialogs = () => [...document.querySelectorAll<HTMLElement>('[role="dialog"]')];
const button = (within: HTMLElement | null | undefined, text: string) =>
  [...(within?.querySelectorAll("button") ?? [])].find(
    (one) => one.textContent?.trim() === text || one.getAttribute("aria-label") === text
  );
async function press(within: HTMLElement | null | undefined, text: string) {
  await act(async () => button(within, text)!.click());
  await settle();
}
const sent = async (): Promise<Call> => {
  await act(async () => until(() => nerve.calls.length === 1, "the change"));
  return nerve.calls[0]!;
};

it("opens the one dialog of the project whose card asks for it, then of the next", async () => {
  await show(false);
  expect(dialogs()).toEqual([]);
  for (const project of open) {
    await press(card(project), "common.join"); // oxlint-disable-line no-await-in-loop -- one after the other
    expect(dialogs().map((dialog) => dialog.textContent)).toEqual([
      expect.stringContaining(`project_dialogs.join.body ${project.name}`),
    ]);
    await press(dialogs()[0], "cancel"); // oxlint-disable-line no-await-in-loop
    expect(dialogs()).toEqual([]);
  }
});

it("keeps the dialog that restores a project until nerve has, then says so, the project's card gone from the archives", async () => {
  const [old, older] = archived as [Project, Project];
  await show(true);
  await press(card(older), "common.actions.restore");
  expect(dialogs()[0]?.textContent).toContain(`project_dialogs.restore.title ${older.name}`);
  await press(dialogs()[0], "restore");
  const change = await sent();
  expect([change.method, change.path.includes(older.id)]).toEqual(["POST", true]);
  expect(button(dialogs()[0], "cancel")?.disabled).toBe(true);
  await act(async () => change.answer(json(200, { ...older, archived_at: null })));
  await settle();
  expect(toasts).toMatchObject([{ type: "success", message: `project_dialogs.restore.done ${older.name}` }]);
  expect([dialogs(), card(older), card(old) === null]).toEqual([[], null, false]);
});

it("asks for the name of the project whose card deletes it", async () => {
  const [old] = archived as [Project, Project];
  await show(true);
  await press(card(old), "common.actions.delete");
  expect(dialogs().map((dialog) => dialog.textContent)).toEqual([
    expect.stringContaining(`project_dialogs.type_project_name ${old.name}`),
  ]);
});
