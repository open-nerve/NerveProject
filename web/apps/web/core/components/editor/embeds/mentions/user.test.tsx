// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { MemoryRouter } from "react-router";
import { beforeEach, expect, it, vi } from "vitest";
import { all, draw, get, host, rest } from "@/lib/fake-dom";
import { issueStoreTab } from "@/store/issue/fake-issue-tab";
import { loadWorkspaceMembers, membershipOf } from "@/store/member/workspace/fake-members";
import { EditorUserMention } from "./user";

vi.mock("@/hooks/use-profile-image", () => import("@/lib/fake-profile-image"));
beforeEach(() => {
  vi.useFakeTimers();
});

it.each([
  { text: "read", tabIndex: undefined, stops: 0 },
  { text: "edited", tabIndex: -2, stops: -2 },
])(
  "in a text that is $text, a mention is a link to the person, and shows who it is as the pointer rests on it",
  async ({ tabIndex, stops }) => {
    const { nerve, app, workspace } = await issueStoreTab();
    await loadWorkspaceMembers(nerve, app.memberRoot, workspace, [membershipOf("Ann", {}, "ws")]);
    await draw(
      <MemoryRouter>
        <EditorUserMention
          id="u-Ann"
          workspaceID={workspace.id}
          workspaceSlug="ws"
          projectId={undefined}
          tabIndex={tabIndex}
        />
      </MemoryRouter>,
      app
    );
    const link = get("link", "@Ann", host);
    expect(link.getAttribute("href")).toBe("/ws/profile/u-Ann");
    expect(link.tabIndex).toBe(stops);
    expect(all("button", host)).toEqual([]);
    await rest(link);
    expect(get("link", "Ann Doe").getAttribute("href")).toBe("/ws/profile/u-Ann");
  }
);
