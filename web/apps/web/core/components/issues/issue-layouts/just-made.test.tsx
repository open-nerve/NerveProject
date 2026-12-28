// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
// Which rows are drawn before the window has them in view: the work item just made on this page alone, so that it does
// not come as a blank row; not a hundred that an import or a script made a moment ago. The rows' visibility is the real
// one, and in jsdom nothing comes into view.
import { act } from "react";
import { MemoryRouter } from "react-router";
import { SWRConfig } from "swr";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { issueSelectionTab } from "@/components/core/modals/fake-issue-selection";
import { json } from "@/lib/auth/fake-nerve";
import { until } from "@/lib/auth/fake-time";
import { names } from "@/lib/fake-dom";
import { issueDetailOf, issueOf } from "@/store/issue/fake-issues";
import { preferencesOf } from "@/store/project/fake-projects";
import { ProjectLayoutRoot } from "./roots/project-layout-root";

vi.unmock("@/components/core/render-if-visible-HOC");
vi.mock("react-router", async (original) => ({
  ...(await original<typeof import("react-router")>()),
  useParams: () => ({ workspaceSlug: "ws", projectId: "A" }),
}));

let tab: Awaited<ReturnType<typeof issueSelectionTab>>;
beforeEach(async () => {
  tab = await issueSelectionTab();
  tab.app.projectRoot.project.confirmProject(tab.project, (project) => ({ ...project, member_role: 20 }));
  await tab.app.state.fetchProjectStates("A");
  tab.nerve.calls.length = 0;
});
afterEach(async () => tab.close());

it.each(["list", "spreadsheet"] as const)(
  "%s draws the row of the work item just made on it, and none of others made a moment ago",
  async (layout) => {
    const now = new Date().toISOString();
    const others = [issueOf("Imported 1"), issueOf("Imported 2")];
    for (const issue of others) Object.assign(issue, { state_id: "state", created_at: now });
    const preferences = preferencesOf();
    Object.assign(preferences.display_filters, { layout, group_by: null, order_by: "-created_at" });
    tab.nerve.respond = (call) => {
      if (call.path === "/api/v0/me/projects/A/preferences") call.answer(json(200, preferences));
      else if (call.method === "GET" && call.path === "/api/v0/projects/A/issues")
        call.answer(json(200, { total: 2, data: others, next_cursor: null }));
      else if (call.method === "POST" && call.path === "/api/v0/projects/A/issues")
        call.answer(json(201, { ...issueDetailOf("made"), name: "Made here", state_id: "state", created_at: now }));
    };
    await tab.render(
      <SWRConfig value={{ provider: () => new Map() }}>
        <MemoryRouter>
          <ProjectLayoutRoot />
        </MemoryRouter>
      </SWRConfig>
    );
    const listed = () => tab.app.issue.projectIssues.pageTotal("ws", "A");
    await until(() => listed() === 2, "the page's list");
    expect(names("link")).toEqual([]);
    await act(async () => void (await tab.app.issue.projectIssues.createIssue("ws", "A", { name: "Made here" })));
    await until(() => listed() === 3, "the work item made");
    expect(names("link")).toEqual([expect.stringContaining("Made here")]);
  }
);
