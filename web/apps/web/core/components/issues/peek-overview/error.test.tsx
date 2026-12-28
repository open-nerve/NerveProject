// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
// What the peek says once one of the sections of its work item could not be read as it opened. A section that has
// nothing is not drawn, and neither is one not read: the peek says why, in place of the work item, and shows it whole
// once it is read again. Stores, SWR and HTTP are real.
import { MemoryRouter } from "react-router";
import { SWRConfig } from "swr";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { all, draw, names, press, settle, takeDown } from "@/lib/fake-dom";
import { json, problem } from "@/lib/auth/fake-nerve";
import { issueDetailOf, issueLinkOf, issueOf } from "@/store/issue/fake-issues";
import { issueStoreTab } from "@/store/issue/fake-issue-tab";
import { IssuePeekOverview } from "./root";

// What else the peek shows has its own tests.
vi.mock("../issue-detail/issue-activity", () => ({ IssueActivity: () => null }));
vi.mock("./issue-detail", () => ({ PeekOverviewIssueDetails: () => null }));
vi.mock("./properties", () => ({ PeekOverviewProperties: () => null }));

let tab: Awaited<ReturnType<typeof issueStoreTab>>;
beforeEach(async () => {
  vi.useFakeTimers();
  tab = await issueStoreTab();
});
afterEach(async () => {
  await takeDown();
  tab.app.dispose();
});

const related = { id: "r", relation_type: "blocking", issue: issueOf("other"), created_at: "2026-10-29T00:00:00Z" };
/** What nerve gives of each section of the work item x. */
const SECTIONS: Record<string, unknown[]> = {
  "sub-issues": [{ ...issueOf("child"), parent_id: "x" }],
  relations: [related],
  links: [issueLinkOf("link", "x")],
};
/** The sections drawn, each by the button that opens it. */
const sections = () =>
  ["sub_work_items", "relations", "links"].filter((section) =>
    names("button").some((name) => name.startsWith(`common.${section}`))
  );

it.each(Object.keys(SECTIONS))(
  "a peek whose %s could not be read says why, and shows the work item once they are",
  async (unread) => {
    let refuses = true;
    tab.nerve.respond = (call) => {
      const what = call.path.split("/").at(-1)!;
      if (what === unread && refuses) call.answer(problem(503, "server_busy"));
      else if (what === "x") call.answer(json(200, { ...issueDetailOf("x"), sub_issues_count: 1, link_count: 1 }));
      else call.answer(json(200, { data: SECTIONS[what] ?? [], next_cursor: null }));
    };
    tab.app.issue.issueDetail.setPeekIssue({ workspaceSlug: "ws", projectId: "A", issueId: "x" });
    await draw(
      <MemoryRouter>
        <SWRConfig value={{ provider: () => new Map() }}>
          <IssuePeekOverview hostScope="test" />
        </SWRConfig>
      </MemoryRouter>,
      tab.app
    );
    await settle();
    expect(all("alert").map(({ textContent }) => textContent)).toEqual(["errors.server_busy common.retry"]);
    expect(sections()).toEqual([]);

    refuses = false;
    await press("common.retry");
    expect(all("alert")).toEqual([]);
    expect(sections()).toEqual(["sub_work_items", "relations", "links"]);
  }
);
