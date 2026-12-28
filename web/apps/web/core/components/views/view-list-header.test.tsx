// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { act } from "react";
import { beforeEach, expect, it, vi } from "vitest";
import { button, click, draw, host, key, type } from "@/lib/fake-dom";
import { ViewsPageStateProvider, useViewsPageState } from "./page-state";
import { ViewListHeader } from "./view-list-header";

// The search of a project's views list, in its header: the page's own, and one with the cycles' and the modules' lists.

vi.mock("@/hooks/store/use-member", () => ({ useMember: () => ({ project: { getProjectMemberIds: () => [] } }) }));

const Searched = () => <output>{useViewsPageState().choices.search}</output>;
/** Turns the list's favorites filter on and off, as its entry in the filters does. */
function Favorites() {
  const { setChoices } = useViewsPageState();
  const toggle = () =>
    setChoices((now) => ({ ...now, filters: { ...now.filters, favorites: !now.filters.favorites } }));
  return <button onClick={toggle}>favorites alone</button>;
}

beforeEach(async () => {
  await draw(
    <ViewsPageStateProvider>
      <ViewListHeader projectId="p-web" />
      <Searched />
      <Favorites />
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

it("marks its filters while the list is filtered, to the favorites alone too", async () => {
  const shown = () => button("common.filters").innerHTML;
  const unfiltered = shown();
  await click("favorites alone");
  expect(shown()).not.toBe(unfiltered);
  await click("favorites alone");
  expect(shown()).toBe(unfiltered);
});
