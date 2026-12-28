// Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only
import type { ReactNode } from "react";
import { vi } from "vitest";
import { draw, pick, takeDown, type } from "@/lib/fake-dom";
import { issueStoreTab } from "@/store/issue/fake-issue-tab";
import { stateOf } from "@/store/project/fake-projects";
import { json } from "@/lib/auth/fake-nerve";

/** Real session stores and selector DOM shared by the calendar, detail widget and selection tests. */
export async function issueSelectionTab() {
  vi.useFakeTimers();
  const tab = await issueStoreTab();
  tab.nerve.respond = (call) => {
    if (call.path.endsWith("/states")) {
      const project = tab.app.projectRoot.project.getProjectById(call.path.split("/").at(-2))!;
      call.answer(json(200, { data: [stateOf(project, "Todo", "unstarted", 1, { id: "state" })] }));
    }
  };
  return {
    ...tab,
    render: (children: ReactNode) => draw(children, tab.app),
    close: async () => {
      await takeDown();
      tab.app.dispose();
    },
    searches: () => tab.nerve.to("/api/v0/workspaces/ws/issue-search"),
  };
}
export const clickSelection = (selector: string) => pick(document.querySelector<HTMLElement>(selector));
export const searchSelection = (text: string) =>
  type(document.querySelector<HTMLInputElement>('[role="combobox"]'), text);
