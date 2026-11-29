// @vitest-environment jsdom
/**
 * Copyright (c) 2026-present OpenNerve
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { act } from "react";
import { unstable_serialize } from "swr";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { RootStore } from "@/store/root.store";
import { projectOf } from "@/store/project/fake-projects";
import { workspaceOf } from "@/store/workspace/fake-workspaces";
import { acme, beta, issueVisitOf, NOW, projectVisitOf, recentsPage } from "./fake-recents-page";
import { RecentsWidget } from ".";

// The home's Recents (M7/P7 spec 2.9, R13, re-98 m3), its widget real over the session's real stores, a fake nerve and
// SWR real (fake-recents-page.tsx); the peek a stand-in (home-peek.test.tsx has its own). Every role of the workspace
// reads the caller's visits there as the widget mounts, every mount its own read, by the workspace's id, its slug and
// the filter: All with no query, a kind with its entity_type. Nothing held: a skeleton while a read is out, a retry's
// too, why it failed with a retry once refused. A list held is drawn, while a read again is out and after it failed;
// empty, the filter's own words. An answer writes its own list: one that comes after the filter or the workspace
// changed does not show under the new one. The title is an h3 (the greeting is the page's one h2); the filter's button
// is named by the title and the filter it shows.

vi.mock("@/lib/store-context", async () => ({
  StoreContext: (await import("react")).createContext<RootStore | undefined>(undefined),
}));
vi.mock("@/lib/auth/api-client", () => ({ tokenManager: { state: { loginId: "one" } }, publicClient: {} }));
vi.mock("@/lib/auth/use-session", () => ({ useSession: () => ({ status: "signed-in", loginId: "one" }) }));
vi.mock("@nerve/i18n", () => import("@/lib/fake-i18n"));
vi.mock("@nerve/propel/toast", () => import("@/lib/fake-toast"));
vi.mock("@nerve/propel/empty-state", () => ({
  EmptyStateCompact: ({ title }: { title: string }) => <p data-empty>{title}</p>,
}));
vi.mock("@/components/issues/peek-overview", () => ({ IssuePeekOverview: () => null }));

const web = projectOf("WEB", acme.id);
const ops = projectOf("OPS", beta.id);
const visitedWeb = projectVisitOf(web);
const visitedItem = issueVisitOf(web, 12, {}, 7);

let page: Awaited<ReturnType<typeof recentsPage>>;

beforeEach(async () => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  vi.useFakeTimers({ now: NOW });
  // what the filter's menu (Headless UI) asks of the browser, which jsdom lacks
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    }
  );
  vi.spyOn(Element.prototype, "getAnimations").mockReturnValue([]);
  page = await recentsPage(<RecentsWidget />);
});
afterEach(async () => {
  await page.dispose();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

/** The widget's region, named by its title. */
const widget = () => page.host.querySelector<HTMLElement>("section[aria-labelledby]");
/** The rows' links, in order. */
const rows = () => [...page.host.querySelectorAll("section li a")].map((link) => link.getAttribute("href"));
const skeleton = () => widget()?.querySelector('[role="status"]') ?? null;
const empty = () => widget()?.querySelector("[data-empty]")?.textContent;
const failure = () => widget()?.querySelector('[role="alert"]')?.textContent;
const button = (name: string) =>
  [...page.host.querySelectorAll("button")].find((candidate) => candidate.textContent === name);
/** The filter's button, named by the widget's title and the filter it shows. */
const filterButton = () => page.host.querySelector<HTMLButtonElement>("section h3 ~ div button");
/** Chooses the filter of option by the filter's menu. */
async function choose(option: string) {
  await act(async () => filterButton()?.click());
  await page.later();
  const item = [...document.querySelectorAll('[role="menuitem"]')].find((entry) => entry.textContent === option);
  if (!(item instanceof HTMLElement)) throw new Error(`no option ${option}`);
  await act(async () => item.click());
  await page.later();
}

describe("RecentsWidget's read", () => {
  it.each([
    { role: "admin", value: 20 },
    { role: "member", value: 15 },
    { role: "guest", value: 5 },
  ] as const)(
    "reads its $role's visits as it mounts: by the workspace's id, its slug and the filter, All with no query",
    async ({ value }) => {
      await page.dispose();
      page = await recentsPage(<RecentsWidget />, [workspaceOf("acme", { role: value }), beta]);
      await page.open();
      const read = await page.read(1);
      expect([
        read.query,
        page.cache.has(unstable_serialize(["RECENT_VISITS", "one", acme.id, "acme", "all"])),
      ]).toEqual([{}, true]);
      await page.answer(read, [visitedWeb]);
      expect(rows()).toEqual([`/acme/projects/${web.id}/issues`]);
    }
  );

  it("reads at every mount: left and entered again at once, it reads again", async () => {
    await page.open();
    await page.answer(await page.read(1), [visitedWeb]);
    await page.move(`/acme/projects/${web.id}/issues`);
    await page.move("/acme");
    expect(rows()).toEqual([`/acme/projects/${web.id}/issues`]);
    await page.answer(await page.read(2), [visitedItem, visitedWeb]);
    expect(rows()).toEqual(["/acme/browse/WEB-12", `/acme/projects/${web.id}/issues`]);
  });

  it.each([
    { option: "home.recents.filters.issues", filter: "issue", query: { entity_type: "issue" } },
    { option: "home.recents.filters.projects", filter: "project", query: { entity_type: "project" } },
  ])("reads the kind $filter's visits as its filter chooses it, by its own key", async ({ option, filter, query }) => {
    await page.open();
    await page.answer(await page.read(1), [visitedItem, visitedWeb]);
    await choose(option);
    const read = await page.read(2);
    expect([read.query, page.cache.has(unstable_serialize(["RECENT_VISITS", "one", acme.id, "acme", filter]))]).toEqual(
      [query, true]
    );
    expect(filterButton()?.getAttribute("aria-label")).toBe(`home.recents.title ${option}`);
  });
});

describe("RecentsWidget's list", () => {
  it("shows a skeleton while nothing is held, then the rows in nerve's order", async () => {
    await page.open();
    const read = await page.read(1);
    expect([skeleton() !== null, rows()]).toEqual([true, []]);
    await page.answer(read, [visitedItem, visitedWeb]);
    expect([skeleton(), rows()]).toEqual([null, ["/acme/browse/WEB-12", `/acme/projects/${web.id}/issues`]]);
  });

  it("says why the read failed while nothing is held, with a retry that reads again", async () => {
    await page.open();
    await page.refuse(await page.read(1));
    expect([skeleton(), failure(), button("common.retry") !== undefined]).toEqual([null, "home.recents.failed", true]);
    await act(async () => button("common.retry")?.click());
    await page.answer(await page.read(2), [visitedWeb]);
    expect([failure(), button("common.retry"), rows()]).toEqual([
      undefined,
      undefined,
      [`/acme/projects/${web.id}/issues`],
    ]);
  });

  it("shows the skeleton, not the failure, while its retry is out with nothing held; refused again, says why again", async () => {
    await page.open();
    await page.refuse(await page.read(1));
    await act(async () => button("common.retry")?.click());
    const again = await page.read(2);
    expect([skeleton() !== null, failure(), button("common.retry")]).toEqual([true, undefined, undefined]);
    await page.refuse(again);
    expect([skeleton(), failure(), button("common.retry") !== undefined]).toEqual([null, "home.recents.failed", true]);
  });

  it("draws the list it holds while a read again is out, and after that read failed: no failure, no retry", async () => {
    await page.open();
    await page.answer(await page.read(1), [visitedItem, visitedWeb]);
    await choose("home.recents.filters.issues");
    await page.answer(await page.read(2), [visitedItem]);
    // back to All: its list held, read again as its key returns
    await choose("home.recents.filters.all");
    const again = await page.read(3);
    expect([again.query, rows()]).toEqual([{}, ["/acme/browse/WEB-12", `/acme/projects/${web.id}/issues`]]);
    await page.refuse(again);
    expect([rows(), failure(), button("common.retry"), skeleton()]).toEqual([
      ["/acme/browse/WEB-12", `/acme/projects/${web.id}/issues`],
      undefined,
      undefined,
      null,
    ]);
  });

  it.each([
    { option: "home.recents.filters.all", words: "home.recents.empty.default" },
    { option: "home.recents.filters.issues", words: "home.recents.empty.issue" },
    { option: "home.recents.filters.projects", words: "home.recents.empty.project" },
  ])("says the filter's own words when its list is empty: $option", async ({ option, words }) => {
    await page.open();
    await page.answer(await page.read(1), option === "home.recents.filters.all" ? [] : [visitedWeb]);
    if (option !== "home.recents.filters.all") {
      await choose(option);
      await page.answer(await page.read(2), []);
    }
    expect([empty(), rows()]).toEqual([words, []]);
  });

  it("shows no late answer of another filter: All's, answered after Work items was chosen, is All's alone", async () => {
    await page.open();
    const all = await page.read(1);
    await choose("home.recents.filters.issues");
    const issues = await page.read(2);
    await page.answer(issues, [visitedItem]);
    await page.answer(all, [visitedWeb]);
    expect(rows()).toEqual(["/acme/browse/WEB-12"]);
  });

  it("shows no late answer of another workspace: acme's, answered on beta's home, is acme's alone", async () => {
    await page.open();
    const there = await page.read(1);
    await page.move("/beta");
    const here = await page.read(1, "beta");
    await page.answer(here, [projectVisitOf(ops)]);
    await page.answer(there, [visitedWeb]);
    expect(rows()).toEqual([`/beta/projects/${ops.id}/issues`]);
  });
});

describe("RecentsWidget's title and filter", () => {
  it("is titled by an h3, and its filter's button is named by the title and the filter it shows", async () => {
    await page.open();
    const title = widget()?.querySelector("h3");
    expect([
      title?.textContent,
      widget()?.getAttribute("aria-labelledby") === title?.id,
      page.host.querySelectorAll("h2").length,
      filterButton()?.getAttribute("aria-label"),
      filterButton()?.textContent,
    ]).toEqual([
      "home.recents.title",
      true,
      0,
      "home.recents.title home.recents.filters.all",
      "home.recents.filters.all",
    ]);
  });
});
