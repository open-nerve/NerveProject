// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */

import { beforeEach, describe, expect, it, vi } from "vitest";
import { json, problem } from "@/lib/auth/fake-nerve";
import { all, button, host, names, press } from "@/lib/fake-dom";
import { toasts } from "@/lib/fake-toast";
import { pageTab, type PageTab } from "@/store/fake-page-tab";
import { projectMemberOf } from "@/store/project/fake-projects";
import { its } from "@/store/user/fake-permissions";
import { ProjectAuthWrapper } from "./project-wrapper";
import type { ProjectAccess } from "./use-project-fetch";

// What the project wrapper shows for each decision of useProjectFetch (M3 design 3.19, 7.6), which the test makes: the
// wrapper, what it draws and the stores are real. The caller is acme's member who sees the project web, no member of it.

const decided = vi.hoisted(() => ({ access: undefined as unknown as ProjectAccess }));
vi.mock("./use-project-fetch", () => ({ useProjectFetch: () => decided.access }));

let tab: PageTab;
beforeEach(async () => {
  vi.useFakeTimers();
  tab = await pageTab(its.outsider);
});
const PAGES = "the pages of the project";
/** Draws the wrapper of web, its page a paragraph, with the decision access. */
async function shown(access: ProjectAccess) {
  decided.access = access;
  await tab.show(
    <ProjectAuthWrapper projectId={tab.web.id}>
      <p>{PAGES}</p>
    </ProjectAuthWrapper>
  );
}
/** The screen it shows instead of the pages: its words, then its buttons. */
const screen = () => [...[...host.querySelectorAll("h3, h3 + p")].map((said) => said.textContent), ...names("button")];
const JOIN = "project_empty_state.no_access.cta_primary";

describe("ProjectAuthWrapper", () => {
  it("shows nothing while nerve's read of the project has not answered", async () => {
    await shown({ kind: "loading" });
    expect(host.textContent).toBe("");
  });

  it("shows that nerve cannot be reached, retried when the page asks by the read's retry", async () => {
    const retry = vi.fn();
    await shown({ kind: "unavailable", retry });
    expect(all("alert").map((alert) => alert.querySelector("h1")?.textContent)).toEqual([
      "auth.session_unavailable.title",
    ]);
    // it says so, and does not try again by itself
    expect(host.textContent).toContain("auth.session_unavailable.description");
    expect(host.textContent).not.toContain("auth.session_unavailable.description_auto_retry");
    await press("auth.session_unavailable.retry");
    expect(retry).toHaveBeenCalledOnce();
  });

  it("shows the join screen to one who sees the project and is no member, whose button joins it, once", async () => {
    await shown({ kind: "not-member", project: tab.web });
    expect(screen()).toEqual([
      "project_empty_state.no_access.title",
      "project_empty_state.no_access.join_description",
      JOIN,
    ]);
    const join = button(JOIN);
    await press(join);
    expect(join.getAttribute("aria-disabled")).toBe("true");
    await press(join);
    expect(tab.sent()).toEqual([["POST", `/api/v0/projects/${tab.web.id}/join`, undefined]]);
    await tab.answer(json(200, projectMemberOf(tab.web, "me", 15)));
    expect(toasts).toEqual([]);
  });

  it("shows nerve's reason when it refuses the join, which may be asked again", async () => {
    await shown({ kind: "not-member", project: tab.web });
    await press(JOIN);
    await tab.answer(problem(403, "forbidden"));
    expect(toasts).toEqual([{ type: "error", title: "toast.error", message: "errors.forbidden" }]);
    expect(button(JOIN).hasAttribute("aria-disabled")).toBe(false);
  });

  it("shows that the project is not found, with nothing to do, when it is not found to him", async () => {
    await shown({ kind: "not-found" });
    expect(screen()).toEqual([
      "project_empty_state.invalid_project.title",
      "project_empty_state.invalid_project.description",
    ]);
  });

  it("shows that the project is archived, whose button opens the archived projects, to a member or anyone", async () => {
    await shown({ kind: "archived", project: { ...tab.web, archived_at: "2026-10-02T09:00:00Z" } });
    const OPEN = "project_empty_state.archived.cta_primary";
    expect(screen()).toEqual(["project_empty_state.archived.title", "project_empty_state.archived.description", OPEN]);
    await press(OPEN);
    expect([tab.address(), tab.sent()]).toEqual(["/acme/projects/archives", []]);
  });

  it("renders the project's pages to its member", async () => {
    await shown({ kind: "member", project: tab.web, reads: {} });
    expect(host.textContent).toBe(PAGES);
  });
});
