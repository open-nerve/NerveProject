/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, vi } from "vitest";
import type { RootStore } from "@/store/root.store";
import { assetTab, avatarTarget, imageFile } from "@/store/asset/fake-assets";

/** Let React commit between animation frames; stop at the condition with a bounded fake-time deadline. */
export async function waitForPickerDOM(done: () => boolean, what: string, remaining = 20_000): Promise<void> {
  if (done()) return;
  if (remaining <= 0) throw new Error(`timed out waiting for ${what}`);
  await act(async () => vi.advanceTimersByTimeAsync(10));
  return waitForPickerDOM(done, what, remaining - 10);
}

/** Real upload session and transport edges, with native controls in JSDOM. */
export async function pickerTab() {
  const tab = await assetTab();
  return { ...(await pickerDOM(tab)), upload: tab.app.asset.createUpload(avatarTarget) };
}

/** What the browser gives of a drop: JSDOM has no DataTransfer. A folder comes as a file of no content. */
export function dropOf(
  kind: "one" | "multiple" | "directory" | "directories" | "text" | "nothing" | "image of a page",
  file = imageFile()
) {
  const [item, folder] = [false, true].map((isDirectory) => ({
    kind: "file",
    webkitGetAsEntry: () => ({ isDirectory }),
  }));
  const text = { kind: "string", webkitGetAsEntry: () => null };
  const dataTransfer = {
    one: { files: [file], items: [item] },
    multiple: { files: [file, file], items: [item, item] },
    directory: { files: [file], items: [folder] },
    directories: { files: [file, file], items: [folder, folder] },
    // formatted: once as it looks, once as plain text
    text: { files: [], items: [text, text] },
    nothing: { files: [], items: [] },
    // with its address and its markup
    "image of a page": { files: [file], items: [text, text, item] },
  }[kind];
  return Object.defineProperty(new Event("drop", { bubbles: true, cancelable: true }), "dataTransfer", {
    value: dataTransfer,
  });
}

/** Native controls shared by profile and content attachment tests. */
export async function pickerDOM<T extends { app: RootStore }>(tab: T) {
  const container = document.createElement("div");
  document.body.append(container);
  const renderer = createRoot(container);
  let sequence = 0;
  const create = vi.spyOn(URL, "createObjectURL").mockImplementation(() => `blob:selection-${++sequence}`);
  const revoke = vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
  const button = (name: string, within: ParentNode = document) => {
    const result = [...within.querySelectorAll<HTMLButtonElement>("button")].find(
      (b) => b.textContent === name || b.getAttribute("aria-label") === name
    );
    expect(result, `button ${name}`).toBeDefined();
    return result!;
  };
  const select = async (files = [imageFile()], within: ParentNode = document) => {
    const input = within.querySelector<HTMLInputElement>('input[type="file"]');
    expect(input).not.toBeNull();
    Object.defineProperty(input!, "files", { configurable: true, value: files });
    await act(async () => input!.dispatchEvent(new Event("change", { bubbles: true })));
  };
  const click = (name: string, within: ParentNode = document) => act(async () => button(name, within).click());
  const dispose = async () => {
    await act(async () => renderer.unmount());
    tab.app.dispose();
    container.remove();
  };
  return { ...tab, container, renderer, create, revoke, select, button, click, dispose };
}
