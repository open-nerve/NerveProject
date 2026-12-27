// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
// The modules of a work item in its detail's sidebar and in its preview: each picked is a change of its own, the one
// added or taken out, and lets the modules whose change is on its way wait, and no other.
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { IssueChange, SetChange } from "@nerve/types";
import { gate } from "@/lib/auth/fake-browser";
import { issueDetailOf, issueStoreTab } from "@/store/issue/fake-issues";
import { IssuePlanningProperties } from "./planning-properties";

vi.mock("@/lib/auth/api-client", () => ({ tokenManager: { state: { loginId: "one" } }, publicClient: {} }));
vi.mock("@/hooks/store/store-context", () => ({ rootStore: undefined }));
vi.mock("@nerve/i18n", () => import("@/lib/fake-i18n"));
vi.mock("@/hooks/store/use-issue-detail", () => ({ useIssueDetail: () => tab.app.issue.issueDetail }));
vi.mock("@/hooks/store/use-project", () => ({ useProject: () => tab.app.projectRoot.project }));
vi.mock("@/hooks/use-planning-names", () => ({ usePlanningNames: () => {} }));
vi.mock("@/components/dropdowns/cycle/dropdown", () => ({ CycleDropdown: () => null }));
// The modules' dropdown as this draws it.
vi.mock("@/components/dropdowns/module/dropdown", () => ({
  ModuleDropdown: (props: NonNullable<typeof drawn>) => {
    drawn = props;
    return null;
  },
}));

let tab: Awaited<ReturnType<typeof issueStoreTab>>;
let drawn: { value: string[]; changing: ReadonlySet<string>; onChange: (change: SetChange) => void } | undefined;
let host: HTMLDivElement;
let renderer: ReturnType<typeof createRoot>;
const handed = vi.fn<(change: IssueChange) => void>();
beforeEach(async () => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  vi.useFakeTimers();
  drawn = undefined;
  handed.mockReset();
  tab = await issueStoreTab();
  tab.app.issue.issues.acceptRead({ ...issueDetailOf("x"), module_ids: ["m"] }, tab.app.issue.captureRead());
  const update = async (_ws: string, _project: string, id: string, change: IssueChange) => {
    handed(change);
    return issueDetailOf(id);
  };
  host = document.createElement("div");
  document.body.append(host);
  renderer = createRoot(host);
  await act(async () =>
    renderer.render(
      <IssuePlanningProperties
        workspaceSlug="ws"
        projectId="A"
        issueId="x"
        issueOperations={{ fetch: async () => {}, update, prepareUpdate: () => update, restore: async () => {} }}
        disabled={false}
      />
    )
  );
});
afterEach(async () => {
  await act(async () => renderer.unmount());
  host.remove();
  tab.app.dispose();
  vi.useRealTimers();
});

it("hands on the module added or taken out", async () => {
  expect(drawn!.value).toEqual(["m"]);
  await act(async () => drawn!.onChange({ add: ["n"] }));
  await act(async () => drawn!.onChange({ remove: ["m"] }));
  expect(handed.mock.calls).toEqual([[{ modules: { add: ["n"] } }], [{ modules: { remove: ["m"] } }]]);
});

it("says which modules a change is on its way of, wherever that was made, until it is over", async () => {
  const { promise, open } = gate();
  const out = tab.app.issue.sends.during("x", ["n"], () => promise);
  await act(async () => {});
  expect([...drawn!.changing]).toEqual(["n"]);
  await act(async () => {
    open();
    await out;
  });
  expect([...drawn!.changing]).toEqual([]);
});
