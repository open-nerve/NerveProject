// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { act } from "react";
import { beforeEach, expect, it, vi } from "vitest";
import { draw, host, key, type } from "@/lib/fake-dom";
import { ViewsPageStateProvider, useViewsPageState } from "./page-state";
import { ViewListHeader } from "./view-list-header";

// The search of a project's views list, in its header: the page's own, and one with the cycles' and the modules' lists.

vi.mock("@/hooks/store/use-member", () => ({ useMember: () => ({ project: { getProjectMemberIds: () => [] } }) }));

const Searched = () => <output>{useViewsPageState().choices.search}</output>;

beforeEach(async () => {
  await draw(
    <ViewsPageStateProvider>
      <ViewListHeader projectId="p-web" />
      <Searched />
    </ViewsPageStateProvider>
  );
});

const field = () => host.querySelector("input");

it("has no search to stop at until it is opened, and none once Escape has cleared and closed it", async () => {
  expect(field()).toBeNull();
  await act(async () => host.querySelector<HTMLElement>('button[aria-label="common.search.label"]')?.click());
  expect(document.activeElement).toBe(field());
  await type(field(), "Bugs");
  expect(host.querySelector("output")?.textContent).toBe("Bugs");
  await key("Escape", {}, field());
  expect([host.querySelector("output")?.textContent, field() === null]).toEqual(["", false]);
  await key("Escape", {}, field());
  expect(field()).toBeNull();
});
