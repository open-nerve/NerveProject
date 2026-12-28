// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { StrictMode, useLayoutEffect } from "react";
import { beforeEach, afterEach, expect, it, vi } from "vitest";
import { draw, takeDown } from "@/lib/fake-dom";
import { issueStoreTab } from "@/store/issue/fake-issue-tab";
import { loadProjects } from "@/store/project/fake-projects";
import { usePermissionScope } from "./use-permission-scope";
import { StoreContext } from "@/hooks/store/store-context";

const state = vi.hoisted(() => ({ tab: undefined as Awaited<ReturnType<typeof issueStoreTab>> | undefined }));
const capture: Record<string, () => () => boolean> = {};
function Host({ id }: { id: string }) {
  capture[id] = usePermissionScope("ws", "A", id);
  return <span>{id}</span>;
}
beforeEach(async () => {
  vi.useFakeTimers();
  state.tab = await issueStoreTab();
});
afterEach(async () => {
  await takeDown();
  state.tab!.app.dispose();
});
it("invalidates an old host's followup when the same session changes issue", async () => {
  await draw(<Host id="one" />, state.tab!.app);
  const old = capture.one!();
  expect(old()).toBe(true);
  await draw(<Host id="two" />, state.tab!.app);
  expect(old()).toBe(false);
  expect(capture.two!()()).toBe(true);
});
it("one host unmount does not retire another host's followup", async () => {
  await draw(
    <>
      <Host key="one" id="one" />
      <Host key="two" id="two" />
    </>,
    state.tab!.app
  );
  const one = capture.one!();
  const two = capture.two!();
  await draw(<Host key="two" id="two" />, state.tab!.app);
  expect(one()).toBe(false);
  expect(two()).toBe(true);
});
it("permission loss and recovery invalidates outstanding followups", async () => {
  await draw(<Host id="one" />, state.tab!.app);
  const old = capture.one!();
  const tab = state.tab!;
  await loadProjects(tab.nerve, tab.app.projectRoot.project, tab.workspace, []);
  await loadProjects(tab.nerve, tab.app.projectRoot.project, tab.workspace, [tab.project]);
  expect(old()).toBe(false);
  expect(capture.one!()()).toBe(true);
});

it("StrictMode reacquisition does not revive a captured followup from its first mount", async () => {
  const snapshots: (() => boolean)[] = [];
  function EffectHost() {
    const take = usePermissionScope("ws", "A", "one");
    useLayoutEffect(() => {
      snapshots.push(take());
    }, [take]);
    return null;
  }
  // the root strict, as the app's entry has it: React repeats the effects of a page's first drawing for no less
  await draw(
    <StrictMode>
      <StoreContext.Provider value={state.tab!.app}>
        <EffectHost />
      </StoreContext.Provider>
    </StrictMode>
  );
  expect(snapshots).toHaveLength(2);
  expect(snapshots[0]!()).toBe(false);
  expect(snapshots[1]!()).toBe(true);
});

it("the session's end invalidates outstanding followups, and none begins after it", async () => {
  await draw(<Host id="one" />, state.tab!.app);
  const old = capture.one!();
  state.tab!.app.dispose();
  expect([old(), capture.one!()()]).toEqual([false, false]);
});
