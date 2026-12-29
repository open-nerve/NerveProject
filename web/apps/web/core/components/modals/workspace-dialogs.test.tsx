// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { act, useContext } from "react";
import { createMemoryRouter, RouterProvider } from "react-router";
import { beforeEach, expect, it, vi } from "vitest";
import { WhereaboutsContext } from "@/components/common/dialogs-of-place";
import { useUnsentForm } from "@/components/common/leave-guard";
import { heldChange } from "@/lib/auth/fake-tab";
import { draw, host } from "@/lib/fake-dom";
import { CommandPaletteStore } from "@/store/command-palette.store";
import { WorkspaceDialogs } from "./workspace-dialogs";

// The dialogs that the commands open from any page of a workspace: those of a project are of the page's, which its
// address names, or the work item that it names by its number, once that is read; and each is of the layout it is
// opened in, the settings' or the projects'. The hosts of a project's and of a work item's are stand-ins, and so is the
// form of a new project.
const ui = vi.hoisted(() => ({ palette: undefined as CommandPaletteStore | undefined, written: false }));
function Seen({ of, projectId = "none" }: { of: string; projectId?: string }) {
  const { isSettings, isOnTheWay } = useContext(WhereaboutsContext);
  return <p>{`${of} ${projectId} ${isSettings ? "settings" : "projects"}${isOnTheWay ? ", on the way" : ""}`}</p>;
}
vi.mock("./work-item-level", () => ({ WorkItemLevelModals: () => <Seen of="work item" /> }));
vi.mock("./project-level", () => ({
  ProjectLevelModals: ({ projectId }: { projectId?: string }) => <Seen of="project" projectId={projectId} />,
}));
function Form() {
  useUnsentForm(ui.written);
  return <form />;
}
vi.mock("@/components/project/create-project-modal", () => ({
  CreateProjectModal: ({ isOpen }: { isOpen: boolean }) => isOpen && <Form />,
}));
vi.mock("@/hooks/store/use-command-palette", () => ({ useCommandPalette: () => ui.palette }));
vi.mock("@/hooks/store/use-issue-detail", () => ({
  useIssueDetail: () => ({
    issue: {
      getIssueIdByIdentifier: (identifier: string) => (identifier === "WEB-1" ? "read" : undefined),
      getIssueById: () => ({ project_id: "web" }),
    },
  }),
}));

const PATHS = ["drafts", "projects/:projectId/issues", "browse/:workItem", "settings", "settings/projects/:projectId"];
let router: ReturnType<typeof createMemoryRouter>;
/** What the page at /ws/slow waits for before it is shown. */
let slow: ReturnType<typeof heldChange<null>>;
beforeEach(async () => {
  slow = heldChange();
  Object.assign(ui, { palette: new CommandPaletteStore(), written: false });
  const element = <WorkspaceDialogs workspaceSlug="ws" />;
  router = createMemoryRouter(
    [
      {
        path: "/:workspaceSlug",
        element,
        children: [
          ...PATHS.map((path) => ({ path, element: null })),
          { path: "slow", element: null, loader: () => slow.sent },
        ],
      },
    ],
    { initialEntries: ["/ws/drafts"] }
  );
  await draw(<RouterProvider router={router} />);
});
const go = (path: string) => act(async () => router.navigate(path));

it.each([
  ["/ws/drafts", "none", "projects"],
  ["/ws/projects/app/issues", "app", "projects"],
  ["/ws/browse/WEB-1", "web", "projects"],
  ["/ws/browse/WEB-2", "none", "projects"],
  ["/ws/settings/projects/app", "app", "settings"],
])("at %s the project's dialogs are of %s, and all are of the layout of the %s", async (path, project, layout) => {
  await go(path);
  expect([...host.querySelectorAll("p")].map((one) => one.textContent)).toEqual([
    `project ${project} ${layout}`,
    `work item none ${layout}`,
  ]);
});

it.each([
  { written: false, to: "/ws/projects/app/issues", stays: true },
  { written: false, to: "/ws/settings", stays: false },
  { written: true, to: "/ws/settings", stays: true },
])("a new project's, written in: $written, is there at $to: $stays", async ({ written, to, stays }) => {
  ui.written = written;
  await act(async () => ui.palette!.toggleCreateProjectModal(true));
  await go(to);
  expect([host.querySelector("form") !== null, ui.palette!.isCreateProjectModalOpen]).toEqual([stays, stays]);
});

it("tells the dialogs that the user is on his way to a page until it is there", async () => {
  await act(async () => void router.navigate("/ws/slow"));
  expect(host.textContent).toBe("project none projects, on the waywork item none projects, on the way");
  await act(async () => slow.answer(null));
  expect(host.textContent).toBe("project none projectswork item none projects");
});
