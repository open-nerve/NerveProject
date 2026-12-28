/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, vi, type Mock } from "vitest";
import { ROLE } from "@nerve/constants";
import { StoreContext } from "@/hooks/store/store-context";
import { type } from "@/lib/fake-dom";
import { issueDetailOf } from "@/store/issue/fake-issues";
import { issueStoreTab } from "@/store/issue/fake-issue-tab";
import { projectOf, loadProjects } from "@/store/project/fake-projects";
import { json } from "@/lib/auth/fake-nerve";
import { until } from "@/lib/auth/fake-time";
import { setAfter } from "@/lib/set-change";
import { IssueLabelSelect } from "./select/dropdown";
import { IssueLabel } from "./issue-detail/label/root";
import { LabelDropdown } from "./issue-layouts/properties/label-dropdown";

vi.mock("react-router", async (original) => ({
  ...(await original<typeof import("react-router")>()),
  useParams: () => ({ workspaceSlug: "ws" }),
  useNavigate: () => vi.fn(),
}));
export let tab: Awaited<ReturnType<typeof issueStoreTab>>;
export let host: HTMLDivElement;
/** Draws in the stores of the tab. */
export let renderer: Pick<Root, "render" | "unmount">;
export const changed: Mock<(ids: string[]) => void | Promise<void>> = vi.fn();
export const choices = [
  { name: "modal", view: (project = "A") => <IssueLabelSelect projectId={project} value={[]} onChange={changed} /> },
  {
    name: "row",
    view: (project = "A") => <LabelDropdown projectId={project} value={[]} onChange={changed} label="labels" />,
  },
  {
    name: "detail",
    view: (project = "A") => {
      // the detail's labels change by the work item's own writes, whose request is changed here, as the others' change is
      let made = 0;
      vi.spyOn(tab.app.issue.api, "update").mockImplementation(async (issue, { add_label_ids, remove_label_ids }) => {
        const held = tab.app.issue.issues.getIssueById(issue)!;
        const label_ids = setAfter(held.label_ids, { add: add_label_ids, remove: remove_label_ids });
        await changed(label_ids);
        return { ...issueDetailOf(issue), label_ids, updated_at: `2027-01-01T00:00:0${++made}Z` };
      });
      return <IssueLabel workspaceSlug="ws" projectId={project} issueId="x" disabled={false} />;
    },
  },
];
beforeEach(async () => {
  vi.useFakeTimers();
  changed.mockReset();
  tab = await issueStoreTab();
  await loadProjects(tab.nerve, tab.app.projectRoot.project, tab.workspace, [
    { ...tab.project, member_role: ROLE.ADMIN },
    projectOf("B", tab.workspace.id, { id: "B", member_role: ROLE.ADMIN }),
  ]);
  tab.nerve.calls.length = 0;
  tab.app.issue.issues.acceptRead(issueDetailOf("x"), tab.app.issue.captureRead());
  tab.nerve.respond = (call) => {
    if (call.method === "GET" && call.path.endsWith("/labels")) call.answer(json(200, { data: [] }));
  };
  host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  renderer = {
    render: (page) => root.render(<StoreContext.Provider value={tab.app}>{page}</StoreContext.Provider>),
    unmount: () => root.unmount(),
  };
});
afterEach(async () => {
  await act(async () => renderer.unmount());
  host.remove();
  tab.app.dispose();
});
export const posts = () => tab.nerve.calls.filter((call) => call.method === "POST");
export const open = async (choice: (typeof choices)[number]) => {
  await act(async () => renderer.render(choice.view()));
  await act(async () => {
    host.querySelector<HTMLButtonElement>("button")!.click();
    await until(() => tab.nerve.calls.length === 1, "labels GET");
    await vi.advanceTimersByTimeAsync(20);
  });
};
export const enter = async () => {
  await type(document.querySelector<HTMLInputElement>("input"), "New name");
  await act(async () => {
    document.querySelector("input")!.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    await until(() => posts().length === 1, "label POST");
  });
};
