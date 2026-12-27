/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { act, createElement, useLayoutEffect } from "react";
import { createRoot } from "react-dom/client";
import { EditorContent } from "@tiptap/react";
import { expect, it, vi } from "vitest";
import type { EditorRefApi, TExtensions } from "@/types";
import { getEditorMetaData } from "../editor-test-fixture";
import { fakeEditorImages } from "@/fake-editor-images";
import { useEditor } from "./use-editor";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

// TipTap builds the editor in an effect after the first commit (immediatelyRender: false), and a native listener can
// run in between: Headless UI's Escape on the window, before React's passive effects. A host that reads the ref then
// must find no editor, not an API over a missing one whose isEditorReadyToDiscard says false as for an unfinished image.
it("exposes the ref only once its editor exists", async () => {
  const ref: { current: EditorRefApi | null } = { current: null };
  const commits: (EditorRefApi | null)[] = [];
  function Host() {
    useEditor({
      disabledExtensions: [],
      editable: true,
      enableHistory: true,
      forwardedRef: ref,
      label: "Text",
      getEditorMetaData,
      initialValue: "<p></p>",
      mentionHandler: { getMentionedEntityDetails: () => undefined, renderComponent: () => null },
    });
    // after useEditor's own layout work in each commit: what a native listener reads before the next effects run
    useLayoutEffect(() => {
      commits.push(ref.current);
    });
    return null;
  }
  const root = createRoot(document.body.appendChild(document.createElement("div")));
  await act(async () => root.render(createElement(Host)));

  expect(commits[0]).toBeNull();
  expect(commits.at(-1)).not.toBeNull();
  expect(ref.current?.isEditorReadyToDiscard()).toBe(true);

  await act(async () => root.unmount());
  expect(ref.current).toBeNull();
});

it("says whether its text is only read, as that changes", async () => {
  const ref: { current: EditorRefApi | null } = { current: null };
  function Host({ editable }: { editable: boolean }) {
    return createElement(EditorContent, {
      editor: useEditor({
        disabledExtensions: [],
        editable,
        enableHistory: true,
        forwardedRef: ref,
        label: "Text",
        getEditorMetaData,
        initialValue: "<p></p>",
        mentionHandler: { getMentionedEntityDetails: () => undefined, renderComponent: () => null },
      }),
    });
  }
  const host = document.body.appendChild(document.createElement("div"));
  const root = createRoot(host);
  const readOnly = async (editable: boolean) => {
    await act(async () => root.render(createElement(Host, { editable })));
    return host.querySelector('[role="textbox"]')!.getAttribute("aria-readonly");
  };
  expect([await readOnly(false), await readOnly(true), await readOnly(false)]).toEqual(["true", null, "true"]);
  await act(async () => root.unmount());
});

it("listens to the end of the images' capability once, however often its host renders, and no more once it is gone", async () => {
  const { images } = fakeEditorImages();
  const listeners = new Set<unknown>();
  const { addEventListener, removeEventListener } = images.signal;
  images.signal.addEventListener = (type: string, listener: EventListener) => {
    listeners.add(listener);
    addEventListener.call(images.signal, type, listener);
  };
  images.signal.removeEventListener = (type: string, listener: EventListener) => {
    listeners.delete(listener);
    removeEventListener.call(images.signal, type, listener);
  };
  const editors = new Set<unknown>();
  function Host({ editable, draft }: { editable: boolean; draft: number }) {
    editors.add(
      useEditor({
        disabledExtensions: [],
        editable,
        enableHistory: true,
        label: "Text",
        getEditorMetaData,
        images,
        initialValue: "<p></p>",
        // new at each render, as a host that keeps none of them hands them over
        mentionHandler: { getMentionedEntityDetails: () => undefined, renderComponent: () => null },
        onChange: () => draft,
      })
    );
    return null;
  }
  const root = createRoot(document.body.appendChild(document.createElement("div")));
  const render = (editable: boolean, draft: number) =>
    act(async () => root.render(createElement(Host, { editable, draft })));

  await render(true, 1);
  await render(true, 2);
  await render(true, 3);
  expect(listeners.size).toBe(1);
  // another editor takes the place of the one that could be written in, and of its listener
  await render(false, 4);
  expect(listeners.size).toBe(1);
  expect(editors.size).toBe(3);

  await act(async () => root.unmount());
  await vi.waitFor(() => expect(listeners.size).toBe(0));
});

it("builds the extensions for an editor it builds, not at each render of its host", async () => {
  const { images } = fakeEditorImages();
  // read as the extensions are built, and only then
  const disabledExtensions: TExtensions[] = [];
  const read = vi.spyOn(disabledExtensions, "includes");
  function Host({ editable, draft }: { editable: boolean; draft: number }) {
    useEditor({
      disabledExtensions,
      editable,
      enableHistory: true,
      label: "Text",
      getEditorMetaData,
      images,
      initialValue: "<p></p>",
      mentionHandler: { getMentionedEntityDetails: () => undefined, renderComponent: () => null },
      onChange: () => draft,
    });
    return null;
  }
  const root = createRoot(document.body.appendChild(document.createElement("div")));
  const render = (editable: boolean, draft: number) =>
    act(async () => root.render(createElement(Host, { editable, draft })));

  await render(true, 1);
  const once = read.mock.calls.length;
  expect(once).toBeGreaterThan(0);
  await render(true, 2);
  await render(true, 3);
  expect(read).toHaveBeenCalledTimes(once);
  await render(false, 4);
  await render(false, 5);
  expect(read).toHaveBeenCalledTimes(2 * once);
  await act(async () => root.unmount());
});
