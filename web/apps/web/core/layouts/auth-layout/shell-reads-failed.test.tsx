// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { act, type ReactNode } from "react";
import { MemoryRouter, Route, Routes } from "react-router";
import { SWRConfig } from "swr";
import { afterEach, expect, it, vi } from "vitest";
import { ProjectSettingsLabelList } from "@/components/labels/project-setting-label-list";
import { ProjectCardList } from "@/components/project/card-list";
import { ProjectMemberList } from "@/components/project/member-list";
import { ProjectStateRoot } from "@/components/project-states";
import { ProjectLayoutRoot } from "@/components/issues/issue-layouts/roots/project-layout-root";
import { SidebarProjectsList } from "@/components/workspace/sidebar/projects-list";
import { issueStoreTab } from "@/store/issue/fake-issue-tab";
import { issueOf, issuePageOf } from "@/store/issue/fake-issues";
import { membershipOf } from "@/store/member/workspace/fake-members";
import { labelOf, preferencesOf, projectMemberOf, stateOf } from "@/store/project/fake-projects";
import { json, problem } from "@/lib/auth/fake-nerve";
import { draw, settle, takeDown } from "@/lib/fake-dom";
import { ProjectAuthWrapper } from "./project-wrapper";
import { WorkspaceAuthWrapper } from "./workspace-wrapper";

// Whatever a project's page of work items or the shells around it read as it opens, one of them failing is said on the
// page, with a retry that reads it again (v0 design 7.7): never a list whose names and filters lack something without a
// word. The reads are those the page itself makes, found as it opens, so that a directory the shells come to read is
// here at once: this test then asks what nerve answers it, and fails while the page says nothing of its failure.

vi.mock("@/components/issues/peek-overview", () => ({ IssuePeekOverview: () => null }));

type Tab = Awaited<ReturnType<typeof issueStoreTab>>;
let tab: Tab | undefined;
afterEach(async () => {
  await takeDown();
  tab?.app.dispose();
  tab = undefined;
});

/** What nerve answers each read of the page, by its path. */
const answersOf = ({ workspace, project }: Tab): Record<string, unknown> => ({
  "/api/v0/workspaces": { data: [workspace] },
  "/api/v0/workspaces/ws/members": { data: [membershipOf("Ann", {}, "ws")] },
  "/api/v0/me/workspaces/ws/preferences": {},
  "/api/v0/workspaces/ws/projects": { data: [project] },
  "/api/v0/workspaces/ws/states": { data: [stateOf(project, "Todo", "unstarted", 1, { id: "state" })] },
  "/api/v0/projects/A": project,
  "/api/v0/projects/A/labels": { data: [labelOf(project, "Bug", 1)] },
  "/api/v0/projects/A/members": { data: [projectMemberOf(project, "Ann")] },
  "/api/v0/projects/A/states": { data: [stateOf(project, "Todo", "unstarted", 1, { id: "state" })] },
  "/api/v0/projects/A/cycles": { data: [] },
  "/api/v0/projects/A/modules": { data: [] },
  "/api/v0/me/projects/A/preferences": preferencesOf(),
  "/api/v0/projects/A/issues": issuePageOf([issueOf("one")]),
});

/** Opens page in a tab of its own, nerve refusing the reads of refused until recovers, and gives the tab. */
async function opened(refused: string[] = [], page: ReactNode = <ProjectLayoutRoot />) {
  vi.useFakeTimers();
  const made = await issueStoreTab();
  tab = made;
  const answers = answersOf(made);
  let busy = refused;
  made.nerve.respond = (call) => {
    if (!(call.path in answers)) throw new Error(`No answer is set for ${call.method} ${call.path}`);
    call.answer(busy.includes(call.path) ? problem(503, "server_busy") : json(200, answers[call.path]));
  };
  await draw(
    <SWRConfig value={{ provider: () => new Map() }}>
      <MemoryRouter initialEntries={["/ws/projects/A/issues"]}>
        <Routes>
          <Route
            path="/:workspaceSlug/projects/:projectId/issues"
            element={
              <WorkspaceAuthWrapper>
                <ProjectAuthWrapper projectId="A">{page}</ProjectAuthWrapper>
              </WorkspaceAuthWrapper>
            }
          />
        </Routes>
      </MemoryRouter>
    </SWRConfig>,
    made.app
  );
  await settle(1_000);
  return { ...made, recovers: () => (busy = []) };
}
/** What stands for what a first read is to give. */
const loader = () => document.querySelector(".animate-pulse");
const alerts = () => [...document.querySelectorAll<HTMLElement>('[role="alert"]')];

/** The reads whose failure the page says nothing of, each with why. */
const SILENT: Record<string, string> = {
  "/api/v0/workspaces":
    "they decide alone whether the workspace is the caller's, and those held stand; their menu says so as it opens",
};

it("says that a read of the page or of the shells around it failed, whichever it is, with a retry of it", async () => {
  const reads = [...new Set((await opened()).nerve.calls.map((call) => call.path))].filter((path) => !(path in SILENT));
  expect(alerts()).toEqual([]);
  expect(reads.length).toBeGreaterThan(10);
  for (const path of reads) {
    await takeDown(); // oxlint-disable-line no-await-in-loop -- one page after the other
    const { nerve } = await opened([path]); // oxlint-disable-line no-await-in-loop
    expect(alerts(), `alerts, ${path} refused`).toHaveLength(1);
    const sent = nerve.to(path).length;
    await act(async () => alerts()[0]!.querySelector("button")!.click()); // oxlint-disable-line no-await-in-loop
    await settle(1_000); // oxlint-disable-line no-await-in-loop
    expect(nerve.to(path).length, `reads of ${path} once retried`).toBeGreaterThan(sent);
  }
});

it.each([
  {
    place: "a project's states",
    // the workspace's states have them too
    paths: ["/api/v0/projects/A/states", "/api/v0/workspaces/ws/states"],
    page: <ProjectStateRoot workspaceSlug="ws" projectId="A" />,
  },
  {
    place: "a project's labels",
    paths: ["/api/v0/projects/A/labels"],
    page: <ProjectSettingsLabelList workspaceSlug="ws" projectId="A" />,
  },
  {
    place: "a project's members",
    paths: ["/api/v0/projects/A/members"],
    page: <ProjectMemberList workspaceSlug="ws" projectId="A" />,
  },
  { place: "the sidebar's projects", paths: ["/api/v0/workspaces/ws/projects"], page: <SidebarProjectsList /> },
  { place: "the page of projects", paths: ["/api/v0/workspaces/ws/projects"], page: <ProjectCardList /> },
])(
  "what shows a directory of the shells says why it could not be read, no loader without an end, and reads it again: $place",
  async ({ paths, page }) => {
    const { recovers } = await opened(paths, page);
    expect([alerts().length, loader()]).toEqual([1, null]);
    expect(alerts()[0]!.textContent).toContain("errors.server_busycommon.retry");
    recovers();
    await act(async () => alerts()[0]!.querySelector("button")!.click());
    await settle(1_000);
    expect([alerts(), loader()]).toEqual([[], null]);
  }
);
