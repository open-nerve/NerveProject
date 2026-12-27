/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { act } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { createEditor, destroyEditors } from "@/editor-test-fixture";
import { fakeEditorImages, mountImages, SOURCE_IMAGE } from "@/fake-editor-images";
import * as viewer from "./modal";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("./modal", { spy: true });

let host: HTMLElement;
let close: () => Promise<void>;

beforeEach(async () => {
  const stub = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
  vi.stubGlobal("ResizeObserver", stub);
  const editor = await createEditor({
    content: `<image-component src="${SOURCE_IMAGE}"></image-component>`.repeat(3),
    images: fakeEditorImages().images,
  });
  ({ host, close } = await mountImages(editor));
});
afterEach(async () => {
  await close();
  destroyEditors();
  document.body.replaceChildren();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

const button = (name: string, within: ParentNode = document) =>
  [...within.querySelectorAll("button")].find((each) => (each.ariaLabel ?? each.textContent) === name)!;
const press = (target: HTMLElement) =>
  act(async () => {
    target.focus();
    target.click();
  });
const dialog = () => document.querySelector<HTMLElement>('[role="dialog"]');

it("has a viewer for the image that is seen in full screen, and none for the others", async () => {
  expect(host.querySelectorAll("img.image-component")).toHaveLength(3);
  expect(viewer.ImageFullScreenModal).not.toHaveBeenCalled();

  const opener = button("View image in full screen", host);
  await press(opener);
  expect(dialog()!.querySelectorAll("img")).toHaveLength(1);
  expect(dialog()!.contains(document.activeElement)).toBe(true);
  await press(button("Zoom in", dialog()!));
  expect(dialog()!.textContent).toContain("150%");

  await press(button("Close image viewer", dialog()!));
  await vi.waitFor(() => expect(dialog()).toBeNull());
  await vi.waitFor(() => expect(document.activeElement).toBe(opener));

  // from the start again
  await press(opener);
  expect(dialog()!.textContent).toContain("100%");
});
