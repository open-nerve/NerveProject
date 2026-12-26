// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { Command } from "cmdk";
import { afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest";
import { initPromise, setLanguage } from "@nerve/i18n";
import { powerKFilter } from "@/components/power-k/ui/modal/filter";
import { issueDetailOf } from "@/store/issue/fake-issues";
import { PowerKWorkItemPrioritiesMenu } from "./priorities-menu";

// The palette's page that sets a work item's priority, in the texts of both languages (the real @nerve/i18n): each
// priority has the name it has everywhere else, and the palette's search finds it by that name.

let host: HTMLDivElement, view: Root;
beforeAll(async () => {
  await initPromise;
});
beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    }
  );
  // oxlint-disable-next-line no-extend-native -- jsdom has no scrolling, which cmdk asks of the item it selects.
  HTMLElement.prototype.scrollIntoView = vi.fn();
  host = document.createElement("div");
  document.body.append(host);
  view = createRoot(host);
});
afterEach(async () => {
  await act(async () => view.unmount());
  host.remove();
  await setLanguage("en");
  Reflect.deleteProperty(HTMLElement.prototype, "scrollIntoView");
  vi.unstubAllGlobals();
});
/** The priorities the page offers under search, as the palette filters it, and what a press on the first one sets. */
async function offers(search = "") {
  const chosen = vi.fn();
  await act(async () =>
    view.render(
      <Command shouldFilter={search !== ""} filter={powerKFilter}>
        <Command.Input value={search} />
        <Command.List>
          <PowerKWorkItemPrioritiesMenu handleSelect={chosen} workItemDetails={issueDetailOf("x")} />
        </Command.List>
      </Command>
    )
  );
  const options = [...host.querySelectorAll<HTMLElement>('[role="option"]')];
  await act(async () => options[0]?.click());
  return [options.map((option) => option.textContent), chosen.mock.calls];
}

it.each([
  ["en", ["Urgent", "High", "Medium", "Low", "None"], "High"],
  ["zh-CN", ["紧急", "高", "中", "低", "无"], "高"],
] as const)("in %s, names the priorities and finds them by their names", async (language, names, search) => {
  await setLanguage(language);
  expect(await offers()).toEqual([names, [["urgent"]]]);
  expect(await offers(search)).toEqual([[search], [["high"]]]);
});
