// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
// What a condition says besides its filter's own words: the name of the control that takes it out, and, with no filter
// for it any more, that it is invalid and why.
import type { ReactNode } from "react";
import { expect, it, vi } from "vitest";
import { WorkItemFilterStore } from "@nerve/shared-state";
import { EIssuesStoreType } from "@nerve/types";
import { saidIn } from "@/lib/fake-languages";
import { FilterItem } from "./root";

// the texts are the app's own
vi.unmock("@nerve/i18n");

// The hint opens on a pointer's hover; here it is the element's title.
vi.mock("@makeplane/propel/components/tooltip", () => ({
  Tooltip: ({ label, children }: { label: string; children: ReactNode }) => <div title={label}>{children}</div>,
}));

it.each([
  {
    language: "en",
    says: "Invalid filter",
    remove: "Remove filter",
    why: "This filter condition is no longer valid. The property may have been deleted or your access to it may have changed.",
  },
  {
    language: "zh-CN",
    says: "无效的筛选条件",
    remove: "移除筛选条件",
    why: "这个筛选条件已失效：它的属性可能已被删除，或您对它的访问权限有变化。",
  },
] as const)("says that a condition is invalid, and offers to take it out, in $language", async (words) => {
  const filter = new WorkItemFilterStore().getOrCreateFilter({
    entityType: EIssuesStoreType.PROJECT,
    entityId: "A",
    initialExpression: { and: [{ priority__in: "high" }] },
  });
  const said = await saidIn(
    words.language,
    <FilterItem condition={filter.allConditions[0]!} filter={filter} showTransition={false} />,
    (host) => ({
      text: host.textContent,
      names: [...host.querySelectorAll("button")].map((button) => button.getAttribute("aria-label")),
      hints: [...host.querySelectorAll("[title]")].map((node) => node.getAttribute("title")),
    })
  );
  expect(said.text).toContain(words.says);
  expect(said.names).toContain(words.remove);
  expect(said.hints).toContain(words.why);
});
