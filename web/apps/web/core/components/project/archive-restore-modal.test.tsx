// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { act } from "react";
import { createMemoryRouter, RouterProvider } from "react-router";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { StoreContext } from "@/hooks/store/store-context";
import { heldChange, switchAccount, type HeldChange } from "@/lib/auth/fake-tab";
import { FakeNerve, json, problem } from "@/lib/auth/fake-nerve";
import { draw, get, key, names, pressButton, settle, takeDown } from "@/lib/fake-dom";
import { toasts } from "@/lib/fake-toast";
import { loadArchivedProjects, loadProjects, projectOf } from "@/store/project/fake-projects";
import { RootStore } from "@/store/root.store";
import { loadWorkspaces, workspaceOf } from "@/store/workspace/fake-workspaces";
import { ArchiveRestoreProjectModal } from "./archive-restore-modal";

// What archiving and restoring a project send and do on the page (M3 design 7.1), the dialog, its buttons and the
// stores real over a fake nerve.

const acme = workspaceOf("acme");
const web = projectOf("WEB", acme.id, { name: "Web" });
const archived_at = "2026-12-01T00:00:00Z";
const onClose = vi.fn();
/** The projects' page, which the page gives way to once this is answered. */
let landing: HeldChange<null>;
let router: ReturnType<typeof createMemoryRouter>;
let nerve: FakeNerve, app: RootStore;
beforeEach(async () => {
  vi.useFakeTimers();
  onClose.mockClear();
  landing = heldChange();
  nerve = new FakeNerve();
  app = new RootStore(nerve.client());
  await loadWorkspaces(nerve, app.workspaceRoot, [acme]);
});
afterEach(async () => {
  await takeDown();
  app.dispose();
});

const address = () => router.state.location.pathname;
/** Draws the dialog of Web, to archive it or to restore it, over the page of its settings. */
async function open(archive: boolean) {
  const store = app.projectRoot.project;
  if (archive) await loadProjects(nerve, store, acme, [web]);
  else await loadArchivedProjects(nerve, store, acme, [{ ...web, archived_at }]);
  nerve.calls.length = 0;
  const dialog = (
    <ArchiveRestoreProjectModal workspaceSlug="acme" projectId={web.id} isOpen onClose={onClose} archive={archive} />
  );
  router = createMemoryRouter(
    [
      { path: "/acme/settings/projects/web", element: dialog },
      { path: "/acme/projects", loader: () => landing.sent, element: <h1>Projects</h1> },
    ],
    { initialEntries: ["/acme/settings/projects/web"] }
  );
  await draw(
    <StoreContext.Provider value={app}>
      <RouterProvider router={router} />
    </StoreContext.Provider>
  );
  await settle();
}
const answer = async (response: Response) => {
  await act(async () => nerve.calls[0]!.answer(response));
  await settle();
};

it.each([
  { archive: true, press: "archive", path: "archive", busy: "common.archiving", said: "project_dialogs.archive" },
  {
    archive: false,
    press: "restore",
    path: "unarchive",
    busy: "project_dialogs.restore.restoring",
    said: "project_dialogs.restore",
  },
])(
  "has nerve $path the project, says so and gives way to the projects",
  async ({ archive, press, path, busy, said }) => {
    await open(archive);
    await pressButton(press);
    expect(nerve.calls).toMatchObject([{ method: "POST", path: `/api/v0/projects/${web.id}/${path}` }]);
    expect([onClose.mock.calls.length, address(), toasts]).toEqual([0, "/acme/settings/projects/web", []]);
    await answer(json(200, { ...web, archived_at: archive ? archived_at : null }));
    expect(toasts).toEqual([{ type: "success", title: `${said}.done_title`, message: `${said}.done` }]);
    expect(onClose).toHaveBeenCalledTimes(1);
    // busy still, until the projects are there
    expect(names("button")).toEqual(["cancel", busy]);
    await act(async () => landing.answer(null));
    await settle();
    expect([address(), names("heading")]).toEqual(["/acme/projects", ["Projects"]]);
  }
);

it("is busy, and cannot be dismissed, until nerve has answered", async () => {
  await open(true);
  await pressButton("archive");
  expect(names("button")).toEqual(["cancel", "common.archiving"]);
  expect((get("button", "cancel") as HTMLButtonElement).disabled).toBe(true);
  expect((get("button", "common.archiving") as HTMLButtonElement).disabled).toBe(true);
  await key("Escape");
  expect(onClose).not.toHaveBeenCalled();
  await answer(problem(403, "forbidden"));
  expect(names("button")).toEqual(["cancel", "archive"]);
  await key("Escape");
  expect(onClose).toHaveBeenCalledTimes(1);
});

it("shows nerve's reason when it refuses, and stays", async () => {
  await open(true);
  await pressButton("archive");
  await answer(problem(403, "forbidden"));
  expect([onClose.mock.calls, address()]).toEqual([[], "/acme/settings/projects/web"]);
  expect(toasts).toEqual([{ type: "error", title: "toast.error", message: "errors.forbidden" }]);
});

it.each([
  { settles: "is answered", response: () => json(200, { ...web, archived_at }) },
  { settles: "is refused", response: () => problem(403, "forbidden") },
])(
  "neither moves nor speaks when the archiving $settles after another tab moved this one to another account",
  async ({ response }) => {
    await open(true);
    await pressButton("archive");
    await act(async () => switchAccount());
    await answer(response());
    expect([onClose.mock.calls, address(), toasts]).toEqual([[], "/acme/settings/projects/web", []]);
  }
);
