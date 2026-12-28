// @vitest-environment jsdom
/**
 * Copyright (c) 2026-present OpenNerve
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Project, RecentVisit } from "@nerve/api-client";
import { answered, json } from "@/lib/auth/fake-nerve";
import { issueDetailOf } from "@/store/issue/fake-issues";
import { membershipOf } from "@/store/member/workspace/fake-members";
import { loadArchivedProjects, loadProjects, projectOf, stateOf } from "@/store/project/fake-projects";
import { acme, issueVisitOf, NOW, projectVisitOf, recentsPage } from "./fake-recents-page";
import { RecentsWidget } from ".";

// The home's Recents' rows (M7/P7 spec 2.9, R13, R14, re-98 m4), in the widget, real over the session's real stores
// and a fake nerve (fake-recents-page.tsx); the peek a stand-in, the peek's selection the store's. A work item's row:
// its number, its name, how long ago, its state when the state store gives it (an archived project's once the widget
// read it, M8 P5 spec §2.9), its priority, its assignees; its link the work item's page. A click (ControlLink) peeks at
// it when the project store gives its project, unarchived, the caller its member; else it follows the link, an archived
// project's that the store holds too. Ctrl/⌘ and the middle button are the browser's: the link, in a new tab. A
// project's row: its icon, identifier, name and how long ago, its members when the store gives the project; its link
// the project's work items, which a click follows.

vi.mock("@/components/issues/peek-overview", () => ({ IssuePeekOverview: () => null }));
// an avatar as its name, so that the test reads whose it is
vi.mock("@makeplane/propel/components/avatar", () => ({
  Avatar: ({ alt, fallback }: { alt?: string; fallback?: string }) => <span aria-label={alt}>{fallback}</span>,
}));

/** The caller's projects in acme: a member's, one he is not a member of, an archived one of his, one not held. */
const web = projectOf("WEB", acme.id, { member_ids: ["u-Bob", "u-Cy"] });
const lab = projectOf("LAB", acme.id, { member_role: null, member_ids: ["u-Bob"] });
const old = projectOf("OLD", acme.id, { archived_at: "2026-11-01T00:00:00Z", member_ids: ["u-Bob"] });
const gone = projectOf("GONE", acme.id);

let page: Awaited<ReturnType<typeof recentsPage>>;

beforeEach(async () => {
  vi.useFakeTimers({ now: NOW });
  page = await recentsPage(<RecentsWidget />);
  const { nerve, app } = page;
  await loadProjects(nerve, app.projectRoot.project, acme, [web, lab]);
  await loadArchivedProjects(nerve, app.projectRoot.project, acme, [old]);
  // the workspace's state catalog: its unarchived projects' the caller is a member of (use-workspace-fetch.ts)
  await answered(
    nerve,
    () => app.state.fetchWorkspaceStates(acme),
    ["GET", "/api/v0/workspaces/acme/states"],
    {
      data: [stateOf(web, "Todo", "unstarted", 1)],
    },
    "the states"
  );
  await answered(
    nerve,
    () => app.memberRoot.workspace.fetchWorkspaceMembers(acme),
    ["GET", "/api/v0/workspaces/acme/members"],
    { data: [membershipOf("Bob"), membershipOf("Cy")] },
    "the members"
  );
  nerve.calls.length = 0;
});
afterEach(async () => {
  await page.dispose();
});

/** Opens acme's home, whose Recents nerve answers with visits. */
async function shown(visits: RecentVisit[]) {
  await page.open();
  await page.answer(await page.read(1), visits);
}
/** The row of the link to href. */
const rowOf = (href: string) => page.host.querySelector<HTMLAnchorElement>(`section li a[href="${href}"]`);
const itemOf = (href: string) => rowOf(href)?.closest("li") ?? null;
/** The labels of a row's images (its state, its priority) and avatars, in order. */
const labelsIn = (href: string) =>
  [...(itemOf(href)?.querySelectorAll("[aria-label]") ?? [])].map((labelled) => labelled.getAttribute("aria-label"));
/**
 * Clicks the row's link as the pointer does, with init's buttons and keys: whether the page let the browser's default
 * happen (the link followed in a new tab, for Ctrl/⌘), which the test then stops, jsdom navigating nowhere.
 */
async function follow(href: string, type: "click" | "auxclick" = "click", init: MouseEventInit = {}) {
  let followed = false;
  const watch = (event: Event) => {
    followed = !event.defaultPrevented;
    event.preventDefault();
  };
  document.addEventListener(type, watch);
  await act(async () => {
    rowOf(href)?.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, button: 0, ...init }));
  });
  document.removeEventListener(type, watch);
  await page.later();
  return followed;
}
const peeked = () => page.app.issue.issueDetail.peekIssue;
const browse = (project: Project, sequence: number) => `/acme/browse/${project.identifier}-${sequence}`;

describe("a work item's row", () => {
  it("shows its number, name, how long ago, its state, priority and assignees; its link is the work item's page", async () => {
    await shown([issueVisitOf(web, 12, { assignee_ids: ["u-Bob"] }, 7)]);
    const item = itemOf(browse(web, 12));
    expect([item?.querySelector("a")?.textContent, labelsIn(browse(web, 12))]).toEqual([
      "WEB-12Item 127 minutes ago",
      ["state: Todo", "priority: high", "Bob"],
    ]);
  });

  it("draws an archived project's work item's state once its archived list and its states are read", async () => {
    await shown([issueVisitOf(old, 3, { state_id: "s-OLD-Todo", priority: "none" })]);
    expect(labelsIn(browse(old, 3))).toEqual(["priority: none"]);
    // nerve answers the read of acme's archived projects, then that of OLD's states
    await act(async () => {
      page.nerve
        .to("/api/v0/workspaces/acme/projects")
        .at(-1)
        ?.answer(json(200, { data: [old] }));
      await vi.advanceTimersByTimeAsync(20);
      const todo = stateOf(old, "Todo", "unstarted", 1);
      page.nerve
        .to(`/api/v0/projects/${old.id}/states`)
        .at(-1)
        ?.answer(json(200, { data: [todo] }));
      await vi.advanceTimersByTimeAsync(20);
    });
    expect(labelsIn(browse(old, 3))).toEqual(["state: Todo", "priority: none"]);
  });

  it("peeks at the work item of a project the caller is a member of, not archived: the link is not followed", async () => {
    const visit = issueVisitOf(web, 12);
    await shown([visit]);
    expect(await follow(browse(web, 12))).toBe(false);
    expect([peeked(), page.location()]).toEqual([
      { workspaceSlug: "acme", projectId: web.id, issueId: visit.entity_id },
      "/acme",
    ]);
  });

  it.each([
    { project: old, held: "an archived project of the caller's, which the store holds (the projects page read it)" },
    { project: lab, held: "a project the caller is not a member of" },
    { project: gone, held: "a project the store does not give" },
  ])("follows the link for $held: no peek", async ({ project }) => {
    await shown([issueVisitOf(project, 4)]);
    expect(await follow(browse(project, 4))).toBe(false);
    expect([peeked(), page.location()]).toEqual([undefined, browse(project, 4)]);
  });

  it.each([
    { by: "Ctrl", type: "click", init: { ctrlKey: true } },
    { by: "⌘", type: "click", init: { metaKey: true } },
    { by: "the middle button", type: "auxclick", init: { button: 1 } },
  ] as const)("leaves $by to the browser: the link, in a new tab; no peek, no move", async ({ type, init }) => {
    await shown([issueVisitOf(web, 12)]);
    expect(await follow(browse(web, 12), type, init)).toBe(true);
    expect([peeked(), page.location()]).toEqual([undefined, "/acme"]);
  });
});

describe("the peek a work item's row opened", () => {
  const item = { ...issueDetailOf("i-WEB-12", web.id), workspace_id: acme.id };
  const visit = issueVisitOf(web, 12);
  const closed = () =>
    act(async () => {
      page.app.issue.issueDetail.setPeekIssue(undefined);
      await vi.advanceTimersByTimeAsync(20);
    });
  const titles = () => [...page.host.querySelectorAll("section li a")].map((link) => link.textContent);

  it("has the visits read again once it closes, for the work item changed or deleted there, the list in place", async () => {
    await shown([visit, projectVisitOf(web)]);
    await follow(browse(web, 12));
    expect(page.reads()).toHaveLength(1);
    await closed();
    const again = await page.read(2);
    expect(titles()).toEqual(["WEB-12Item 125 minutes ago", "WEBWEB5 minutes ago"]);
    await page.answer(again, [projectVisitOf(web)]);
    expect(titles()).toEqual(["WEBWEB5 minutes ago"]);
    await page.later(500);
    expect(page.reads()).toHaveLength(2);
  });

  it("has them read once more when nerve confirms a change made there only after it has closed", async () => {
    const issues = page.app.issue.issueDetail.issue;
    const path = `/api/v0/issues/${item.id}`;
    await answered(
      page.nerve,
      () => issues.fetchIssueCore("acme", web.id, item.id),
      ["GET", path],
      item,
      "the work item"
    );
    await shown([visit]);
    await follow(browse(web, 12));
    let saving: Promise<unknown> | undefined;
    await act(async () => void (saving = issues.updateIssue("acme", web.id, item.id, { name: "Typed last" })));
    await closed();
    await page.answer(await page.read(2), [visit]);
    const later = { ...item, name: "Typed last", updated_at: "2026-11-29T10:00:01Z" };
    await act(async () => {
      page.nerve.calls.find((call) => call.method === "PATCH" && call.path === path)?.answer(json(200, later));
      await saving;
    });
    await page.answer(await page.read(3), [issueVisitOf(web, 12, { name: "Typed last" })]);
    expect(titles()).toEqual(["WEB-12Typed last5 minutes ago"]);
    await page.later(500);
    expect(page.reads()).toHaveLength(3);
  });
});

describe("a project's row", () => {
  it("shows its identifier, name and how long ago, its members while the store gives it; a click follows its link", async () => {
    await shown([projectVisitOf(web, 2)]);
    const link = `/acme/projects/${web.id}/issues`;
    expect([rowOf(link)?.textContent, labelsIn(link)]).toEqual(["WEBWEB2 minutes ago", ["Bob", "Cy"]]);
    expect(await follow(link)).toBe(false);
    expect(page.location()).toBe(link);
  });

  it("draws no members for a project the store does not give", async () => {
    await shown([projectVisitOf(gone)]);
    expect(labelsIn(`/acme/projects/${gone.id}/issues`)).toEqual([]);
  });
});
