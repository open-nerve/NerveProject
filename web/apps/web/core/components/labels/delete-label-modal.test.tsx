// @vitest-environment jsdom
/**
 * Copyright (c) 2026-present OpenNerve
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { act, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest";
import type { Label } from "@nerve/api-client";
import { initPromise, setLanguage } from "@nerve/i18n";
import { noContent } from "@/lib/auth/fake-nerve";
import { until } from "@/lib/auth/fake-time";
import { waitForPickerDOM } from "@/components/assets/fake-image-picker";
import { listTab, loadLabels, webLabels } from "@/store/fake-project-lists";
import { LabelStore } from "@/store/label.store";
import { DeleteLabelModal } from "./delete-label-modal";

// What the deletion of a label says it deletes (M3 design 3.16: the labels under a label go with it), in the texts of
// both languages (the real @nerve/i18n), the labels under it counted in the actual label store.

const held = vi.hoisted(() => ({ store: undefined as LabelStore | undefined }));
vi.mock("@/hooks/store/use-label", () => ({ useLabel: () => held.store }));
vi.mock("@/lib/auth/api-client", () => import("@/lib/auth/fake-tab"));

const { bug, feature, frontend, backend } = webLabels;

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
let host: HTMLDivElement, root: Root;
let tab: Awaited<ReturnType<typeof listTab<LabelStore>>>;
beforeAll(async () => {
  await initPromise;
});
beforeEach(async () => {
  vi.useFakeTimers();
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    }
  );
  vi.spyOn(Element.prototype, "getAnimations").mockReturnValue([]);
  tab = await listTab(LabelStore);
  held.store = tab.store;
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  held.store = undefined;
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

const body = () => document.querySelector('[role="dialog"] p')?.textContent;
async function ask(label: Label, labels: Label[]) {
  await loadLabels(tab.nerve, tab.store, labels);
  await act(async () => root.render(<DeleteLabelModal isOpen onClose={() => undefined} data={label} />));
}

it.each([
  [
    "en",
    "no label",
    bug,
    [bug, feature, frontend],
    "Are you sure you want to delete bug? This will remove the label from every work item and from the views that filter by it.",
  ],
  [
    "en",
    "one label",
    feature,
    [bug, feature, frontend],
    "Are you sure you want to delete feature? 1 label under it will also be deleted. This will remove them all from every work item and from the views that filter by them.",
  ],
  [
    "en",
    "two labels",
    feature,
    [bug, feature, frontend, backend],
    "Are you sure you want to delete feature? 2 labels under it will also be deleted. This will remove them all from every work item and from the views that filter by them.",
  ],
  [
    "zh-CN",
    "no label",
    bug,
    [bug, feature, frontend],
    "确定要删除 bug 吗？这个标签将从全部工作项和按它筛选的视图中移除。",
  ],
  [
    "zh-CN",
    "two labels",
    feature,
    [bug, feature, frontend, backend],
    "确定要删除 feature 吗？它之下的 2 个标签也会一起删除。这些标签将从全部工作项和按它们筛选的视图中移除。",
  ],
] as const)("in %s, given %s under the label, says what goes", async (language, _, label, labels, text) => {
  await setLanguage(language);
  await ask(label, [...labels]);
  expect(body()).toBe(text);
  expect(document.querySelector('[role="dialog"] p span')?.textContent).toBe(label.name);
});

it("counts the labels under it as the store has them, one read while it is open too", async () => {
  await setLanguage("en");
  await ask(feature, [feature, frontend]);
  expect(body()).toContain("1 label under it");
  await act(async () => {
    await loadLabels(tab.nerve, tab.store, [feature, frontend, backend]);
  });
  expect(body()).toContain("2 labels under it");
});

/** The dialog as the labels' page shows it: the page lets the label go as the dialog closes. */
function Page() {
  const [label, setLabel] = useState<Label | null>(feature);
  return <DeleteLabelModal isOpen={!!label} onClose={() => setLabel(null)} data={label} />;
}
const press = (name: string) =>
  act(async () =>
    [...document.querySelectorAll<HTMLButtonElement>('[role="dialog"] button')]
      .find((button) => button.textContent === name)!
      .click()
  );
it.each(["Cancel", "Delete"] as const)("closed by %s, says the same until it is gone", async (how) => {
  await setLanguage("en");
  await loadLabels(tab.nerve, tab.store, [feature, frontend, backend]);
  await act(async () => root.render(<Page />));
  const asked = body();
  expect(asked).toContain("delete feature? 2 labels under it");
  const said = new Set<ReturnType<typeof body>>();
  const watch = new MutationObserver(() => {
    if (document.querySelector('[role="dialog"]')) said.add(body());
  });
  watch.observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true });
  await press(how);
  if (how === "Delete") {
    const deletions = () => tab.nerve.calls.filter((call) => call.method === "DELETE");
    await act(async () => until(() => deletions().length === 1, "the deletion"));
    await act(async () => deletions()[0]!.answer(noContent()));
  }
  await waitForPickerDOM(() => !document.querySelector('[role="dialog"]'), "the dialog gone");
  watch.disconnect();
  expect([...said]).toEqual([asked]);
});
