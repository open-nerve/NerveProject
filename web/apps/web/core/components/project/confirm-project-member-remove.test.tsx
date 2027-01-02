// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { MemoryRouter, Route, Routes } from "react-router";
import { expect, it, vi } from "vitest";
import { draw } from "@/lib/fake-dom";
import { ConfirmProjectMemberRemove } from "./confirm-project-member-remove";

vi.mock("@nerve/i18n", () => import("@/lib/fake-i18n-values"));
vi.mock("@/hooks/store/user", () => ({ useUser: () => ({ data: { id: "me" } }) }));
vi.mock("@/hooks/store/use-project", () => ({
  useProject: () => ({
    currentProjectDetails: { name: "Previous project" },
    getProjectById: (id: string) => ({ name: "Project " + id }),
  }),
}));

it("names the project being left from the active route even before the router store catches up", async () => {
  const submit = vi.fn();
  await draw(
    <MemoryRouter initialEntries={["/acme/projects/web"]}>
      <Routes>
        <Route
          path="/:workspaceSlug/projects/:projectId"
          element={<ConfirmProjectMemberRemove data={{ id: "me" }} isOpen onClose={vi.fn()} onSubmit={submit} />}
        />
      </Routes>
    </MemoryRouter>
  );
  expect(document.body.textContent).toContain("Project web");
  expect(document.body.textContent).not.toContain("Previous project");
  expect(submit).not.toHaveBeenCalled();
});
