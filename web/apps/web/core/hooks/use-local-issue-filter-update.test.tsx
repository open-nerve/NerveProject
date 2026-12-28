// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { act } from "react";
import { draw, takeDown } from "@/lib/fake-dom";
import { StoreContext } from "@/hooks/store/store-context";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { issuePageOf, requestedIssue } from "@/store/issue/fake-issues";
import { issueStoreTab } from "@/store/issue/fake-issue-tab";
import { loadProjects } from "@/store/project/fake-projects";
import { heldChange } from "@/lib/auth/fake-tab";
import { json } from "@/lib/auth/fake-nerve";
import { useLocalIssueFilterUpdate } from "./use-local-issue-filter-update";
const bound = vi.hoisted(() => ({ failures: [] as unknown[] }));
vi.mock("@/hooks/use-refusal-toast", () => ({ useRefusalToast: () => (e: unknown) => bound.failures.push(e) }));
let tab: Awaited<ReturnType<typeof issueStoreTab>>;
const render = (node: React.ReactNode) => draw(<StoreContext.Provider value={tab.app}>{node}</StoreContext.Provider>);
let update: ReturnType<typeof useLocalIssueFilterUpdate>;
function Probe({ target = "A" }: { target?: string }) {
  update = useLocalIssueFilterUpdate("ws", "A", target);
  return null;
}
beforeEach(async () => {
  vi.useFakeTimers();
  tab = await issueStoreTab();
  bound.failures.length = 0;
  await render(<Probe />);
  const first = await requestedIssue(
    tab.nerve,
    () => tab.app.issue.archivedIssues.fetchIssues("ws", "A", { limit: 10 }),
    ["GET", "/api/v0/projects/A/issues"]
  );
  first.call.answer(json(200, issuePageOf([])));
  await first.promise;
});
afterEach(async () => {
  await takeDown();
  tab.app.dispose();
});
it.each([false, true])("consumes a current non-read refusal once (synchronous=%s)", async (synchronous) => {
  const error = new Error("local change failed");
  await expect(
    update(() => {
      if (synchronous) throw error;
      return Promise.reject(error);
    })
  ).resolves.toBeUndefined();
  expect(bound.failures).toEqual([error]);
});
it.each(["target ABA", "permission ABA", "unmount", "retire"] as const)(
  "does not report an old refusal after %s",
  async (ending) => {
    const held = heldChange<void>();
    const pending = update(() => held.sent);
    if (ending === "target ABA") {
      await render(<Probe target="B" />);
      await render(<Probe />);
    } else if (ending === "permission ABA") {
      await act(async () => {
        await loadProjects(tab.nerve, tab.app.projectRoot.project, tab.workspace, []);
        await loadProjects(tab.nerve, tab.app.projectRoot.project, tab.workspace, [tab.project]);
      });
    } else if (ending === "retire") tab.app.dispose();
    else await render(null);
    held.refuse(new Error("old local refusal"));
    await pending;
    expect(bound.failures).toEqual([]);
  }
);
it("does not invoke an update captured by an ended host", async () => {
  const old = update;
  await render(null);
  const send = vi.fn(async () => undefined);
  await old(send);
  expect(send).not.toHaveBeenCalled();
});
