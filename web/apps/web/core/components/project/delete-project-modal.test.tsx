// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { act } from "react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { switchAccount } from "@/lib/auth/fake-tab";
import { FakeNerve, noContent, problem } from "@/lib/auth/fake-nerve";
import { draw, get, key, press, settle, takeDown, type } from "@/lib/fake-dom";
import { toasts } from "@/lib/fake-toast";
import { loadProjects, projectOf } from "@/store/project/fake-projects";
import { RootStore } from "@/store/root.store";
import { loadWorkspaces, workspaceOf } from "@/store/workspace/fake-workspaces";
import { DeleteProjectModal } from "./delete-project-modal";

// What the deletion of a project sends and does on the page (M3 design 7.1, 9.5): the dialog, its form and the stores
// are real, over a fake nerve; the test types and presses as a person would.

const acme = workspaceOf("acme");
const web = projectOf("WEB", acme.id, { name: "Web" });
const WORDS = "project_dialogs.delete";
/** A page of the project's own. */
const ITS = `/acme/projects/${web.id}/settings`;
const onClose = vi.fn();
let nerve: FakeNerve, app: RootStore, address: string;
function Address() {
  address = useLocation().pathname;
  return null;
}
beforeEach(async () => {
  vi.useFakeTimers();
  onClose.mockClear();
  nerve = new FakeNerve();
  app = new RootStore(nerve.client());
  await loadWorkspaces(nerve, app.workspaceRoot, [acme]);
  await loadProjects(nerve, app.projectRoot.project, acme, [web]);
  nerve.calls.length = 0;
});
afterEach(async () => {
  await takeDown();
  app.dispose();
});

const show = async (isOpen = true, at = ITS) => {
  await draw(
    <MemoryRouter initialEntries={[at]}>
      <Address />
      <Routes>
        <Route
          path="/:workspaceSlug/projects/:projectId?/*"
          element={<DeleteProjectModal isOpen={isOpen} project={web} onClose={onClose} />}
        />
      </Routes>
    </MemoryRouter>,
    app
  );
  await settle();
};
const field = (which: "projectName" | "confirmDelete") =>
  document.querySelector<HTMLInputElement>(`input[name="${which}"]`)!;
/** Types name and words into the two inputs, and submits the form as Enter in it does. */
async function confirm(name: string, words = `${WORDS}.confirmation`, at = ITS) {
  await show(true, at);
  await type(field("projectName"), name);
  await type(field("confirmDelete"), words);
  await act(async () => field("confirmDelete").form!.requestSubmit());
  await settle();
}
const answer = async (response: Response) => {
  await act(async () => nerve.calls[0]!.answer(response));
  await settle();
};

const DELETED = { type: "success", title: "toast.success", message: "project_dialogs.delete.deleted" };

describe("DeleteProjectModal", () => {
  it("empties once it has gone, and never what is typed into it once it is open again", async () => {
    await show();
    await type(field("projectName"), "We");
    await press("cancel");
    expect(onClose).toHaveBeenCalledTimes(1);
    await show(false);
    await show();
    await type(field("projectName"), "Web");
    await settle(1_000);
    expect(field("projectName").value).toBe("Web");
    await press("cancel");
    await show(false);
    await settle(1_000);
    await show();
    expect(field("projectName").value).toBe("");
  });

  it("deletes the project once its name and the words are typed; its own page gives way to the projects", async () => {
    await confirm("Web");
    expect(nerve.calls).toMatchObject([{ method: "DELETE", path: `/api/v0/projects/${web.id}` }]);
    expect([onClose.mock.calls.length, address, toasts]).toEqual([0, ITS, []]);
    await answer(noContent());
    expect([onClose.mock.calls.length, address]).toEqual([1, "/acme/projects"]);
    expect(toasts).toEqual([DELETED]);
    expect(app.projectRoot.project.getProjectById(web.id)).toBeUndefined();
  });

  it.each([
    { page: "the archived projects'", at: "/acme/projects" },
    { page: "another project's", at: "/acme/projects/p-ops/settings" },
  ])("stays on a page that is not the project's, $page, and says so", async ({ at }) => {
    await confirm("Web", undefined, at);
    await answer(noContent());
    expect([onClose.mock.calls.length, address, toasts]).toEqual([1, at, [DELETED]]);
  });

  it.each([
    { typed: "another name", name: "Web app", words: undefined },
    { typed: "other words", name: "Web", words: "delete it" },
  ])("deletes nothing when the form has $typed, and offers no deletion", async ({ name, words }) => {
    await confirm(name, words);
    expect((get("button", `${WORDS}.title`) as HTMLButtonElement).disabled).toBe(true);
    expect([nerve.calls, onClose.mock.calls, address, toasts]).toEqual([[], [], ITS, []]);
  });

  it("cannot be dismissed while the deletion is out; shows nerve's reason when it refuses, and stays", async () => {
    await confirm("Web");
    expect((get("button", "cancel") as HTMLButtonElement).disabled).toBe(true);
    await press("deleting");
    await key("Escape");
    expect(onClose).not.toHaveBeenCalled();
    await answer(problem(403, "forbidden"));
    expect(nerve.calls, "sent once, nor again once answered").toHaveLength(1);
    expect([onClose.mock.calls, address]).toEqual([[], ITS]);
    expect(toasts).toEqual([{ type: "error", title: "toast.error", message: "errors.forbidden" }]);
    await key("Escape");
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it.each([
    { settles: "is answered", response: noContent },
    { settles: "is refused", response: () => problem(403, "forbidden") },
  ])(
    "neither moves nor speaks when the deletion $settles after another tab moved this one to another account",
    async ({ response }) => {
      await confirm("Web");
      await act(async () => switchAccount());
      await answer(response());
      expect([onClose.mock.calls, address, toasts]).toEqual([[], ITS, []]);
    }
  );
});
