/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import type { Content, Extensions } from "@tiptap/core";
// local imports
import type { IEditorProps } from "./editor";

type TCoreHookProps = Pick<
  IEditorProps,
  "disabledExtensions" | "editorClassName" | "editorProps" | "getEditorMetaData" | "handleEditorReady"
>;

export type TEditorHookProps = TCoreHookProps &
  Pick<
    IEditorProps,
    | "autofocus"
    | "images"
    | "forwardedRef"
    | "label"
    | "mentionHandler"
    | "onChange"
    | "placeholder"
    | "showPlaceholderOnEmpty"
    | "tabIndex"
  > & {
    editable: boolean;
    enableHistory: boolean;
    /** What this kind of editor has beside what every one does. */
    extensions?: Extensions;
    initialValue?: Content;
  };
