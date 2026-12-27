/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { afterEach, expect, it } from "vitest";
// constants
import { CORE_EXTENSIONS } from "@/constants/extension";
import { createEditor, destroyEditors } from "../editor-test-fixture";
import { drawnViews } from "./draw-still";

afterEach(() => {
  destroyEditors();
  document.body.replaceChildren();
});

// One that is forgotten is drawn as its HTML: as high as that is, and with the page asking for the image of an <img>.
it("draws each node itself that an editor has a view of its own for", async () => {
  const editor = await createEditor();
  const names = new Set<string>();
  editor.view.someProp("nodeViews", (views) => {
    for (const name of Object.keys(views)) names.add(name);
  });
  // its view is made of the same elements as its HTML
  expect(names.delete(CORE_EXTENSIONS.TASK_ITEM)).toBe(true);
  const drawn = Object.keys(drawnViews({ mentions: [], isPartial: false }, ""));
  expect(drawn.toSorted()).toEqual([...names].toSorted());
});
