// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
// The other sub-work items of the parent, as its menu shows them once opened: read again when the tab holds them no more.
import { act } from "react";
import { Menu } from "@headlessui/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { RootStore } from "@/store/root.store";
import { json } from "@/lib/auth/fake-nerve";
import { issueDetailOf, issueOf } from "@/store/issue/fake-issues";
import { issueSelectionTab } from "@/components/core/modals/fake-issue-selection";
import { IssueParentSiblings } from "./siblings";

vi.mock("@/hooks/store/store-context", async () => ({
  StoreContext: (await import("react")).createContext<RootStore | undefined>(undefined),
}));
vi.mock("@/lib/auth/api-client", () => ({
  tokenManager: { state: { status: "signed-in", loginId: "one" }, start: async () => {}, subscribe: () => () => {} },
  publicClient: {},
}));
vi.mock("@nerve/i18n", () => import("@/lib/fake-i18n"));

const [parent, one, other] = [
  { ...issueDetailOf("whole"), sub_issues_count: 2 },
  { ...issueOf("one"), parent_id: "whole", sequence_id: 7 },
  { ...issueOf("other"), parent_id: "whole", sequence_id: 8 },
];
let tab: Awaited<ReturnType<typeof issueSelectionTab>>;
beforeEach(async () => {
  tab = await issueSelectionTab();
});
afterEach(async () => tab.close());

const root = () => tab.app.issue;
const show = (parentId = "whole") =>
  tab.render(
    <Menu>
      <Menu.Items static>
        <IssueParentSiblings
          workspaceSlug="ws"
          currentIssue={{ ...issueDetailOf("one"), ...one }}
          parentId={parentId}
        />
      </Menu.Items>
    </Menu>
  );
const text = () => document.body.textContent;
const reads = () => tab.nerve.to("/api/v0/issues/whole/sub-issues");
const answer = () =>
  act(async () =>
    reads()
      .at(-1)!
      .answer(json(200, { data: [one, other] }))
  );

it("says that it reads the others, never that there are none, when they are read again as if for the first time", async () => {
  root().issues.acceptRead(parent, root().captureRead());
  await show();
  expect(text()).toBe("common.loading");
  await answer();
  expect(text()).toBe("A-8");
  await tab.render(null);
  await show();
  expect(text(), "those held are shown at once").toBe("A-8");
  await tab.render(null);
  await act(async () => {
    root().acceptListIssues(
      Array.from({ length: 2000 }, (_, n) => issueOf(`${n}`)),
      root().captureRead()
    );
    await vi.advanceTimersByTimeAsync(3000);
  });
  expect(root().issues.held("whole")).toBeUndefined();
  root().issues.acceptRead(parent, root().captureRead());
  await show();
  expect(text()).toBe("common.loading");
  // SWR, which has kept its answer, asks again a frame later.
  await act(async () => void (await vi.advanceTimersByTimeAsync(20)));
  expect(reads()).toHaveLength(2);
  await answer();
  expect(text()).toBe("A-8");
});

it("says that there are no others when the work item is the parent's only one", async () => {
  root().issues.acceptRead({ ...issueDetailOf("small"), sub_issues_count: 1 }, root().captureRead());
  await show("small");
  await act(async () =>
    tab.nerve
      .to("/api/v0/issues/small/sub-issues")
      .at(-1)!
      .answer(json(200, { data: [{ ...one, parent_id: "small" }] }))
  );
  expect(text()).toBe("common.no_sibling_work_items");
});
