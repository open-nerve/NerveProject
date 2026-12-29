// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { act, createContext, useContext, StrictMode, type ComponentProps, type ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { EIssuesStoreType } from "@nerve/types";
import { WhereaboutsContext } from "@/components/common/dialogs-of-place";
import { useUnsentForm } from "@/components/common/leave-guard";
import { draw, host, takeDown } from "@/lib/fake-dom";
import { loadProjects } from "@/store/project/fake-projects";
import { CommandPaletteStore } from "@/store/command-palette.store";
import { issueDetailOf } from "@/store/issue/fake-issues";
import { issueStoreTab } from "@/store/issue/fake-issue-tab";
import { settle } from "@/lib/auth/fake-time";
import { json, noContent } from "@/lib/auth/fake-nerve";
import type { CreateUpdateIssueModal } from "@/components/issues/issue-modal/modal";
import type { DeleteIssueModal } from "@/components/issues/delete-issue-modal";
import { WorkItemLevelModals } from "./work-item-level";

const ui = vi.hoisted(() => ({
  navigate: vi.fn(),
  remove: vi.fn(),
  written: false,
  params: { workspaceSlug: "ws" } as { workspaceSlug: string; projectId?: string; workItem?: string },
}));
vi.mock("react-router", () => ({ useParams: () => useContext(ParamsContext), useNavigate: () => ui.navigate }));
vi.mock("@/hooks/store/use-command-palette", () => ({ useCommandPalette: () => commands }));
vi.mock("@/hooks/use-issues-actions", () => ({ useIssuesActions: () => ({ removeIssue: ui.remove }) }));
// The host is the target. These leaves expose the real props it hands to its forms.
vi.mock("@/components/issues/issue-modal/modal", () => ({
  CreateUpdateIssueModal: (props: ComponentProps<typeof CreateUpdateIssueModal>) => {
    createProps = props;
    return props.isOpen ? <Form /> : null;
  },
}));
vi.mock("@/components/issues/delete-issue-modal", () => ({
  DeleteIssueModal: (props: ComponentProps<typeof DeleteIssueModal>) => {
    deleteProps = props;
    return props.isOpen ? <span>delete</span> : null;
  },
}));
/** The new work item's form, in which something is written where the test says so. */
function Form() {
  useUnsentForm(ui.written);
  return <span>create</span>;
}
const ParamsContext = createContext(ui.params);
let tab: Awaited<ReturnType<typeof issueStoreTab>>;
let commands: CommandPaletteStore;
let createProps: ComponentProps<typeof CreateUpdateIssueModal>;
let deleteProps: ComponentProps<typeof DeleteIssueModal>;
beforeEach(async () => {
  vi.useFakeTimers();
  tab = await issueStoreTab();
  commands = new CommandPaletteStore();
  ui.navigate.mockReset();
  ui.remove.mockReset();
  ui.written = false;
  ui.params = { workspaceSlug: "ws", projectId: "A", workItem: `${tab.project.identifier}-1` };
  tab.nerve.respond = (call) => {
    if (call.method === "GET" && call.path === "/api/v0/issues/old") call.answer(json(200, issueDetailOf("old")));
  };
  expect(
    (await settle(tab.app.issue.issueDetail.issue.fetchIssueCore("ws", "A", "old"), "detail")).error
  ).toBeUndefined();
  tab.nerve.respond = undefined;
});
afterEach(async () => {
  await takeDown();
  tab.app.dispose();
});
const IN_PROJECTS = { isSettings: false, isOnTheWay: false };
const IN_SETTINGS = { isSettings: true, isOnTheWay: false };
const view = (key = "commands", isSettings = false) => (
  <WhereaboutsContext.Provider key={key} value={isSettings ? IN_SETTINGS : IN_PROJECTS}>
    <WorkItemLevelModals />
  </WhereaboutsContext.Provider>
);
const render = async (children: ReactNode) =>
  draw(<ParamsContext.Provider value={ui.params}>{children}</ParamsContext.Provider>, tab.app);

it("closesOwnedModalsOnScopeChange and clears allowed projects", async () => {
  await render(view());
  await act(async () => {
    commands.toggleCreateIssueModal(true, undefined, ["A"]);
    commands.toggleDeleteIssueModal(true);
  });
  ui.params = { ...ui.params, projectId: "B" };
  await render(view());
  expect(commands.isCreateIssueModalOpen).toBe(false);
  expect(commands.isDeleteIssueModalOpen).toBe(false);
  expect(commands.createWorkItemAllowedProjectIds).toBeUndefined();
});
it("closes a new work item with nothing in it as the user goes from no project's page to the settings", async () => {
  ui.params = { workspaceSlug: "ws" };
  await render(view());
  await act(async () => commands.toggleCreateIssueModal(true));
  await render(view());
  expect(commands.isCreateIssueModalOpen).toBe(true);
  await render(view("commands", true));
  expect(commands.isCreateIssueModalOpen).toBe(false);
});
describe("a new work item written in as the user arrives at another page", () => {
  const permission = async (role: 5 | 20) => {
    const projects = [{ ...tab.project, member_role: role }];
    const read = await loadProjects(tab.nerve, tab.app.projectRoot.project, tab.workspace, projects);
    expect(read.error).toBeUndefined();
  };
  beforeEach(async () => {
    ui.written = true;
    await render(view());
    await act(async () => {
      commands.toggleCreateIssueModal(true, EIssuesStoreType.CYCLE, ["A"]);
      commands.toggleDeleteIssueModal(true);
    });
    ui.params = { workspaceSlug: "ws", projectId: "B" };
    await render(view());
  });
  it("stays as it was opened, while the deletion of the page's closes; and closes by its own", async () => {
    expect([commands.isCreateIssueModalOpen, commands.isDeleteIssueModalOpen]).toEqual([true, false]);
    expect(createProps).toMatchObject({ allowedProjectIds: ["A"], isProjectFixed: true });
    await act(async () => createProps.onClose());
    expect(commands.isCreateIssueModalOpen).toBe(false);
  });
  it("closes once the user's permission in the project it was opened in is another", async () => {
    await act(async () => permission(5));
    expect(commands.isCreateIssueModalOpen).toBe(false);
  });
  it("closes with the workspace, and a late close of it is not the next one's", async () => {
    const oldClose = createProps.onClose;
    await render(view("another workspace's"));
    expect(commands.isCreateIssueModalOpen).toBe(false);
    await act(async () => commands.toggleCreateIssueModal(true));
    await act(async () => oldClose());
    expect(commands.isCreateIssueModalOpen).toBe(true);
  });
});
it("keepsTheNewOwnersModalWhenTheOldHostUnmounts", async () => {
  await render(<>{view("old")}</>);
  await render(
    <>
      {view("old")}
      {view("new")}
    </>
  );
  await act(async () => commands.toggleCreateIssueModal(true));
  await render(<>{view("new")}</>);
  expect(commands.isCreateIssueModalOpen).toBe(true);
  await render(null);
  expect(commands.isCreateIssueModalOpen).toBe(false);
});
it("doesNotFinishAnOldHostsActionInTheNewScope", async () => {
  await render(view());
  const oldClose = createProps.onClose;
  let finish!: () => void;
  ui.remove.mockImplementation(
    () =>
      new Promise<void>((resolve) => {
        finish = resolve;
      })
  );
  let pending!: Promise<void>;
  await act(async () => {
    pending = Promise.resolve(deleteProps.onSubmit!());
  });
  ui.params = { ...ui.params, projectId: "B" };
  await render(view());
  await act(async () => commands.toggleCreateIssueModal(true));
  await act(async () => {
    finish();
    await pending;
    oldClose();
  });
  expect(ui.navigate).not.toHaveBeenCalled();
  expect(commands.isCreateIssueModalOpen).toBe(true);
});
it("keeps workspace creation available without a project under StrictMode", async () => {
  ui.params = { workspaceSlug: "ws" };
  await render(<StrictMode>{view("workspace")}</StrictMode>);
  await act(async () => commands.toggleCreateIssueModal(true));
  expect(host.textContent).toContain("create");
  await render(null);
  expect(commands.isCreateIssueModalOpen).toBe(false);
});
it("a current deletion refusal is not reported to the modal as success", async () => {
  await render(view());
  const error = new Error("refused");
  ui.remove.mockRejectedValue(error);
  await expect(deleteProps.onSubmit!()).rejects.toBe(error);
  expect(ui.navigate).not.toHaveBeenCalled();
});

it("permission ABA retires the command owner's callbacks even when the route and issue return unchanged", async () => {
  await render(view());
  await act(async () => commands.toggleCreateIssueModal(true));
  const oldClose = createProps.onClose;
  await act(async () => {
    const guest = { ...tab.project, member_role: 5 as const };
    const changed = await loadProjects(tab.nerve, tab.app.projectRoot.project, tab.workspace, [guest]);
    expect(changed.error).toBeUndefined();
    expect(changed.value).toEqual([guest]);
    const restored = await loadProjects(tab.nerve, tab.app.projectRoot.project, tab.workspace, [tab.project]);
    expect(restored.error).toBeUndefined();
    expect(restored.value).toEqual([tab.project]);
  });
  expect(commands.isCreateIssueModalOpen).toBe(false);
  await act(async () => commands.toggleCreateIssueModal(true));
  await act(async () => oldClose());
  expect(commands.isCreateIssueModalOpen).toBe(true);
});

it("a route ABA does not let the first same-issue close callback dismiss the new modal", async () => {
  await render(view());
  await act(async () => commands.toggleCreateIssueModal(true));
  const oldClose = createProps.onClose;
  ui.params = { ...ui.params, projectId: "B" };
  await render(view());
  ui.params = { ...ui.params, projectId: "A" };
  await render(view());
  await act(async () => commands.toggleCreateIssueModal(true));
  await act(async () => oldClose());
  expect(commands.isCreateIssueModalOpen).toBe(true);
});

it("a confirmed deletion on the numbered route navigates even after its canonical entity disappears", async () => {
  ui.params = { workspaceSlug: "ws", workItem: `${tab.project.identifier}-1` };
  await render(view());
  await act(async () => commands.toggleDeleteIssueModal(true));
  ui.remove.mockImplementation((project: string, id: string) =>
    tab.app.issue.issueDetail.issue.removeIssue("ws", project, id)
  );
  tab.nerve.respond = (call) => call.answer(noContent());
  await act(async () => {
    const result = await settle(Promise.resolve(deleteProps.onSubmit!()), "confirmed deletion");
    expect(result.error).toBeUndefined();
  });
  expect(tab.app.issue.issues.getIssueById("old")).toBeUndefined();
  expect(ui.navigate).toHaveBeenCalledExactlyOnceWith("/ws/projects/A/issues");
});
