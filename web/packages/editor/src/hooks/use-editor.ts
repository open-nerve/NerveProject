/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useEditor as useTiptapEditor } from "@tiptap/react";
import { useImperativeHandle, useLayoutEffect, useMemo, useRef } from "react";
// extensions
import { CoreEditorExtensions } from "@/extensions";
import { getDocumentHTML } from "@/extensions/stored-html";
// helpers
import { getEditorRefHelpers } from "@/helpers/editor-ref";
// props
import { CoreEditorProps } from "@/props";
import { CORE_EXTENSIONS } from "@/constants/extension";
// types
import type { EditorRefApi, TEditorHookProps } from "@/types";
const defaultEditorProps: NonNullable<TEditorHookProps["editorProps"]> = {};

export const useEditor = (props: TEditorHookProps) => {
  const {
    autofocus = false,
    disabledExtensions,
    editable = true,
    editorClassName = "",
    editorProps = defaultEditorProps,
    enableHistory,
    extensions = [],
    images,
    forwardedRef,
    getEditorMetaData,
    handleEditorReady,
    initialValue,
    isTouchDevice,
    label,
    mentionHandler,
    onChange,
    onEditorFocus,
    onTransaction,
    placeholder,
    showPlaceholderOnEmpty,
    tabIndex,
  } = props;

  const mergedEditorProps = useMemo(() => {
    const { attributes, ...customEditorProps } = editorProps;
    return { ...CoreEditorProps({ editable, editorClassName, attributes, label }), ...customEditorProps };
  }, [editable, editorClassName, editorProps, label]);

  // The editor keeps the extensions it was built with, so what a host may change for them is read through a ref.
  const latestPlaceholder = useRef(placeholder);
  useLayoutEffect(() => {
    latestPlaceholder.current = placeholder;
  }, [placeholder]);

  // The editor is built anew for these alone, and the extensions, of which it keeps those it was built with, with it.
  const signal = images?.signal;
  const editorExtensions = useMemo(
    () => [
      ...CoreEditorExtensions({
        disabledExtensions,
        editable,
        enableHistory,
        images,
        getEditorMetaData,
        isTouchDevice,
        mentionHandler,
        placeholder: latestPlaceholder,
        showPlaceholderOnEmpty,
        tabIndex,
      }),
      ...extensions,
    ],
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- the rest is read as an editor is built, and by it alone
    [editable, signal]
  );

  const editor = useTiptapEditor(
    {
      editable,
      immediatelyRender: false,
      shouldRerenderOnTransaction: false,
      autofocus,
      // Markdown already parses formatting (including escaped syntax). Only non-Markdown transforms
      // run afterwards, so mark paste rules cannot reinterpret the resulting literal text.
      enablePasteRules: [CORE_EXTENSIONS.CUSTOM_LINK, CORE_EXTENSIONS.EMOJI],
      editorProps: mergedEditorProps,
      extensions: editorExtensions,
      content: initialValue,
      onCreate: () => handleEditorReady?.(true),
      onTransaction: () => {
        onTransaction?.();
      },
      onUpdate: ({ editor: updatedEditor }) => {
        onChange?.(updatedEditor.getJSON(), getDocumentHTML(updatedEditor));
      },
      onDestroy: () => handleEditorReady?.(false),
      onFocus: onEditorFocus,
    },
    [editable, signal]
  );

  // With explicit recreation dependencies TipTap does not synchronize options on an ordinary render.
  // Refusal attributes must reach the existing field before its parent's committed focus effect.
  // Setting options also draws the view again, which is what shows another placeholder.
  useLayoutEffect(() => {
    if (editor && !editor.isDestroyed) editor.setOptions({ editorProps: mergedEditorProps });
  }, [editor, mergedEditorProps, placeholder]);

  // The ref is the editor's: null until TipTap has built it (immediatelyRender: false builds it in an effect after the
  // first commit), so a host can tell an editor still being created from one that is busy (isEditorReadyToDiscard).
  useImperativeHandle<EditorRefApi | null, EditorRefApi | null>(
    forwardedRef,
    () => (editor ? getEditorRefHelpers({ editor, getEditorMetaData }) : null),
    [editor, getEditorMetaData]
  );

  if (!editor) {
    return null;
  }

  return editor;
};
