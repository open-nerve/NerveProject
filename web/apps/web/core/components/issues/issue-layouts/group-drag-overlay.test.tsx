/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { renderToStaticMarkup } from "react-dom/server";
import { beforeAll, expect, it, vi } from "vitest";
import { initPromise, setLanguage } from "@nerve/i18n";
import { GroupDragOverlay } from "./group-drag-overlay";

// the texts are the app's own
vi.unmock("@nerve/i18n");

// What a group says of a work item dragged over it while the layout is not in the order set by hand, in the texts of
// both languages (the real @nerve/i18n).

beforeAll(async () => {
  await initPromise;
});

it.each([
  ["en", 'This layout is ordered by <span class="font-semibold">Last created</span>.'],
  ["zh-CN", '此布局按<span class="font-semibold">最近创建</span>排序。'],
] as const)(
  "in %s, says how the layout is ordered in one sentence, the order set apart",
  async (language, sentence) => {
    await setLanguage(language);
    const says = renderToStaticMarkup(
      <GroupDragOverlay
        dragColumnOrientation="justify-start"
        canOverlayBeVisible
        isDraggingOverColumn
        orderBy="-created_at"
      />
    );
    expect(says).toContain(`<span>${sentence}</span>`);
  }
);
