// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */

import { beforeEach, describe, expect, it, vi } from "vitest";
import { all, host, press } from "@/lib/fake-dom";
import { pageTab, type PageTab } from "@/store/fake-page-tab";
import { accountOf } from "@/store/member/fake-users";
import { seedAccount } from "@/store/user/fake-account";
import type { WorkspaceAccess } from "./use-workspace-fetch";
import { WorkspaceAuthWrapper } from "./workspace-wrapper";

// What the workspace wrapper shows for each decision of useWorkspaceFetch (M3 design 7.2, 8.3), which the test makes:
// the wrapper, what it draws and the stores are real.

const decided = vi.hoisted(() => ({ access: undefined as unknown as WorkspaceAccess }));
vi.mock("./use-workspace-fetch", () => ({ useWorkspaceFetch: () => decided.access }));

let tab: PageTab;
beforeEach(async () => {
  vi.useFakeTimers();
  tab = await pageTab();
  await seedAccount(tab.nerve, tab.app.user, accountOf("me"));
});
const PAGES = "the pages of the workspace";
/** Draws the wrapper of the address's workspace, its page a paragraph, with the decision access. */
async function shown(access: WorkspaceAccess) {
  decided.access = access;
  await tab.show(
    <WorkspaceAuthWrapper>
      <p>{PAGES}</p>
    </WorkspaceAuthWrapper>
  );
}

describe("WorkspaceAuthWrapper", () => {
  it("shows that nerve cannot be reached, retried when the page asks by the list's retry", async () => {
    const retry = vi.fn();
    await shown({ kind: "unavailable", retry });
    expect(all("alert").map((alert) => alert.querySelector("h1")?.textContent)).toEqual([
      "auth.session_unavailable.title",
    ]);
    expect(host.textContent).not.toContain(PAGES);
    expect(retry).not.toHaveBeenCalled();
    await press("auth.session_unavailable.retry");
    expect(retry).toHaveBeenCalledOnce();
  });

  it("shows a wait while the caller's workspaces are not there", async () => {
    await shown({ kind: "loading" });
    expect(host.querySelectorAll("img")).toHaveLength(1);
    expect(host.textContent).toBe("");
  });

  it.each([
    {
      has: "others",
      hasWorkspaces: true,
      links: [
        ["workspace_not_found.go_home", "/"],
        ["workspace_not_found.visit_profile", "/settings/profile/general"],
      ],
    },
    {
      has: "none",
      hasWorkspaces: false,
      links: [["workspace_not_found.create_workspace", "/create-workspace"]],
    },
  ])("shows that the workspace is not found, with where to go when he has $has", async ({ hasWorkspaces, links }) => {
    await shown({ kind: "not-found", hasWorkspaces });
    for (const said of ["workspace_not_found.title", "workspace_not_found.description", "me@example.com"])
      expect(host.textContent).toContain(said);
    expect(all("link").map((link) => [link.textContent, link.getAttribute("href")])).toEqual(links);
    expect(host.textContent).not.toContain(PAGES);
  });

  it("renders the workspace's pages when it is the caller's", async () => {
    await shown({ kind: "ready", workspace: tab.acme, reads: {} });
    expect(host.textContent).toBe(PAGES);
  });
});
