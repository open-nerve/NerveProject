// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { EIssuesStoreType } from "@nerve/types";
import { draw, takeDown } from "@/lib/fake-dom";
import { issueStoreTab } from "@/store/issue/fake-issue-tab";
import { IssuesStoreContext, useIssueStoreType } from "./use-issue-layout-store";

const fixture = vi.hoisted(() => ({
  params: {} as Record<string, string>,
}));
vi.mock("react-router", () => ({ useParams: () => fixture.params }));

let tab: Awaited<ReturnType<typeof issueStoreTab>>;
beforeEach(async () => {
  vi.useFakeTimers();
  tab = await issueStoreTab();
  fixture.params = {};
});
afterEach(async () => {
  await takeDown();
  tab.app.dispose();
});
async function mount(
  run: () => void,
  context?: EIssuesStoreType,
  use?: (render: () => Promise<void>) => Promise<void>
) {
  const Probe = () => {
    run();
    return null;
  };
  const render = () =>
    draw(
      <IssuesStoreContext.Provider value={context}>
        <Probe />
      </IssuesStoreContext.Provider>,
      tab.app
    );
  await render();
  await use?.(render);
  await draw(null);
}

it("keeps project/profile route selection, explicit context and a generic route without project", async () => {
  await mount(() => expect(useIssueStoreType()).toBe(EIssuesStoreType.DEFAULT));
  fixture.params = { projectId: "A" };
  await mount(() => expect(useIssueStoreType()).toBe(EIssuesStoreType.PROJECT));
  fixture.params = { userId: "user" };
  await mount(() => expect(useIssueStoreType()).toBe(EIssuesStoreType.PROFILE));
  fixture.params = { globalViewId: "view" };
  await mount(() => expect(useIssueStoreType()).toBe(EIssuesStoreType.ARCHIVED), EIssuesStoreType.ARCHIVED);
});
