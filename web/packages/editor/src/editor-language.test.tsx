/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { act, createRef } from "react";
import { createRoot, type Root } from "react-dom/client";
import type { Editor } from "@tiptap/core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { setLanguage, translate } from "@nerve/i18n";
import { RichTextEditorWithRef } from "@/components/editors";
import { getSlashCommandFilteredSections } from "@/extensions/slash-commands/command-items-list";
import type { EditorRefApi } from "@/types";
import { createEditor, destroyEditors, getEditorMetaData, typeText } from "./editor-test-fixture";
import { fakeEditorImages, mountImages, nativeImage, SOURCE_IMAGE } from "./fake-editor-images";

/** The functions that end what listens to the language now, outside React. */
const listening = vi.hoisted(() => new Set<() => void>());
vi.mock("@nerve/i18n", async (load) => {
  const i18n = await load<typeof import("@nerve/i18n")>();
  const onLanguageChange: typeof i18n.onLanguageChange = (changed) => {
    const stop = i18n.onLanguageChange(changed);
    listening.add(stop);
    return () => {
      listening.delete(stop);
      stop();
    };
  };
  return { ...i18n, onLanguageChange };
});

// The language of the page is not the document's: it changes under an open editor, whose document stays to the letter.

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
let host: HTMLDivElement;
let root: Root;
beforeEach(() => {
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    }
  );
  host = document.body.appendChild(document.createElement("div"));
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => root.unmount());
  await setLanguage("en");
  destroyEditors();
  document.body.replaceChildren();
  localStorage.clear();
  vi.unstubAllGlobals();
});

const speak = (language: "en" | "zh-CN") => act(async () => setLanguage(language));

const TABLE = "<table><tbody><tr><td><p>Cell</p></td></tr></tbody></table>";
const TASKS =
  '<ul data-type="taskList"><li data-type="taskItem" data-checked="false"><p>Milk</p></li><li data-type="taskItem" data-checked="true"><p></p></li></ul>';

/** What is drawn without React says, element by element. */
const outsideReact = () => ({
  placeholder: host.querySelector("[data-placeholder]")?.getAttribute("data-placeholder"),
  handle: host.querySelector(".editor-drag-handle")?.getAttribute("aria-label"),
  insert: [".table-column-insert-button", ".table-row-insert-button"].map((button) => {
    const { title, ariaLabel } = host.querySelector<HTMLButtonElement>(button)!;
    return [title, ariaLabel];
  }),
  tasks: Array.from(host.querySelectorAll<HTMLInputElement>('input[type="checkbox"]'), (box) => box.ariaLabel),
});

const ENGLISH = {
  handle: "Block actions",
  insert: [
    ["Insert columns", "Insert columns"],
    ["Insert rows", "Insert rows"],
  ],
  tasks: ["Task item checkbox for Milk", "Task item checkbox for empty task item"],
};
const CHINESE = {
  handle: "内容块操作",
  insert: [
    ["插入列", "插入列"],
    ["插入行", "插入行"],
  ],
  tasks: ["待办：Milk", "空的待办项"],
};

const mount = async (initialValue: string) => {
  const ref = createRef<EditorRefApi>();
  const changed = vi.fn();
  await act(async () =>
    root.render(
      <RichTextEditorWithRef
        ref={ref}
        id="spoken"
        editable
        dragDropEnabled
        bubbleMenuEnabled={false}
        disabledExtensions={[]}
        label="Text"
        getEditorMetaData={getEditorMetaData}
        initialValue={initialValue}
        mentionHandler={{ renderComponent: () => null }}
        onChange={changed}
      />
    )
  );
  // the table's buttons come a task after the editor
  await vi.waitFor(() => expect(host.querySelector(".ProseMirror")).not.toBeNull());
  if (initialValue.includes("<table>"))
    await vi.waitFor(() => expect(host.querySelector(".table-row-insert-button")).not.toBeNull());
  const { editor } = host.querySelector(".ProseMirror") as HTMLElement & { editor: Editor };
  return { editor, ref, changed };
};

describe("an open editor whose page changes its language", () => {
  it("says it in what React does not draw, and back", async () => {
    await mount(`<h2></h2>${TABLE}${TASKS}`);
    const drawn = () => [...host.querySelectorAll('input[type="checkbox"], .ProseMirror li')];
    const before = drawn();
    expect(before).toHaveLength(4);
    expect(outsideReact()).toEqual({ placeholder: "Heading 2", ...ENGLISH });
    await speak("zh-CN");
    expect(outsideReact()).toEqual({ placeholder: "二级标题", ...CHINESE });
    await speak("en");
    expect(outsideReact()).toEqual({ placeholder: "Heading 2", ...ENGLISH });
    // renamed where they are: the tasks are not drawn again
    expect(drawn().map((element, at) => element === before[at])).toEqual([true, true, true, true]);
  });

  it("opens in it, too", async () => {
    await speak("zh-CN");
    await mount(`<h6></h6>${TABLE}${TASKS}`);
    expect(outsideReact()).toEqual({ placeholder: "六级标题", ...CHINESE });
  });

  it("keeps its field, caret, history and unsaved text", async () => {
    const { editor, ref, changed } = await mount("<p>Saved</p>");
    const field = editor.view.dom;
    field.focus();
    editor.commands.setTextSelection(6);
    typeText(editor, " typed");
    editor.commands.setTextSelection(3);
    changed.mockClear();
    await speak("zh-CN");
    expect(host.querySelector(".ProseMirror")).toBe(field);
    expect(document.activeElement).toBe(field);
    expect(editor.isDestroyed).toBe(false);
    expect([editor.getText(), editor.state.selection.from]).toEqual(["Saved typed", 3]);
    expect(changed).not.toHaveBeenCalled();
    await act(async () => ref.current!.undo());
    expect(editor.getText()).toBe("Saved");
  });

  it("names a task by what it says by now", async () => {
    const { editor } = await mount(TASKS);
    editor.commands.setTextSelection(7);
    await act(async () => typeText(editor, "!"));
    expect(editor.getText()).toContain("Milk!");
    const name = () => host.querySelector<HTMLInputElement>('input[type="checkbox"]')!.ariaLabel;
    expect(name()).toBe("Task item checkbox for Milk!");
    await speak("zh-CN");
    expect(name()).toBe("待办：Milk!");
  });

  it("listens as long as it is there", async () => {
    const { editor } = await mount(`<h2></h2>${TABLE}${TASKS}`);
    // the placeholder, the handle, the buttons of the tables and each of the tasks
    expect(listening.size).toBe(5);
    await act(async () => root.render(null));
    // TipTap ends the editor a moment after its component
    await vi.waitFor(() => expect(editor.isDestroyed).toBe(true));
    expect(listening.size).toBe(0);
  });
});

describe("what an image says", () => {
  it("tells why it cannot be read in the page's language, also one that changes", async () => {
    const fake = fakeEditorImages();
    const editor = await createEditor({
      content: `<image-component src="${SOURCE_IMAGE}"></image-component>`,
      images: fake.images,
    });
    const tab = await mountImages(editor);
    await act(async () => fake.publish({ phase: "error", i18n_message: "errors.asset_not_found" }));
    const alert = () => tab.host.querySelector('[role="alert"]')!;
    expect(alert().firstChild!.textContent).toBe(translate("errors.asset_not_found", { lng: "en" }));
    expect(alert().querySelector("button")!.textContent).toBe("Retry");
    await speak("zh-CN");
    expect(alert().firstChild!.textContent).toBe(translate("errors.asset_not_found"));
    expect(alert().firstChild!.textContent).not.toBe(translate("errors.asset_not_found", { lng: "en" }));
    expect(alert().querySelector("button")!.textContent).toBe("重试");
    await tab.close();
  });

  it("tells how far its file is, and why it did not come", async () => {
    const fake = fakeEditorImages();
    const editor = await createEditor({ content: "<p></p>", images: fake.images });
    const tab = await mountImages(editor);
    await speak("zh-CN");
    const status = () => tab.host.querySelector(".image-upload-component p")!.textContent;
    await act(async () => editor.commands.insertImageComponent({ event: "drop", file: nativeImage() }));
    const told = [status()];
    for (const phase of ["queued", "uploading", "confirming"] as const) {
      act(() => fake.pending[0]!.operation.onPhase(phase));
      told.push(status());
    }
    await act(async () => fake.pending[0]!.reject(new Error("errors.asset_too_large")));
    told.push(status());
    expect(told).toEqual([
      "正在准备图片",
      "等待上传",
      "正在上传图片",
      "正在确认图片",
      translate("errors.asset_too_large"),
    ]);
    // a file whose number nerve cannot have given
    await act(async () => tab.host.querySelectorAll<HTMLButtonElement>("button")[1]!.click());
    await act(async () => fake.pending[1]!.resolve("no-uuid"));
    expect(status()).toBe("返回的图片编号无效");
    await tab.close();
  });
});

it("writes the same document whatever the page's language, command by command", async () => {
  const commands = getSlashCommandFilteredSections({ disabledExtensions: ["image"] })({ query: "" }).flatMap(
    ({ items }) => items
  );
  const written = async () => {
    const documents = await Promise.all(
      commands.map(async ({ key, command }) => {
        const editor = await createEditor({ content: "<p>Text</p>" });
        command({ editor, range: { from: 1, to: 1 } });
        return [key, editor.getHTML()];
      })
    );
    destroyEditors();
    return documents;
  };
  const english = await written();
  await speak("zh-CN");
  expect(await written()).toEqual(english);
});
