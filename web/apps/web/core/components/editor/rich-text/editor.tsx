/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { forwardRef, lazy, Suspense } from "react";
import type { EditorRefApi } from "@nerve/editor";
import { cn } from "@nerve/utils";
import { TextRoom } from "../text-room";
import type { RichTextEditorWrapperProps } from "./types";

const LoadedEditor = lazy(() =>
  import("./editor-implementation").then((module) => ({ default: module.RichTextEditor }))
);

export const RichTextEditor = forwardRef<EditorRefApi, RichTextEditorWrapperProps>(function RichTextEditor(props, ref) {
  const { containerClassName, displayConfig, initialValue } = props;
  return (
    <Suspense
      fallback={
        <TextRoom
          html={initialValue}
          className={cn("relative pb-3 pl-3", containerClassName)}
          fontSize={displayConfig?.fontSize}
        />
      }
    >
      <LoadedEditor {...props} ref={ref} />
    </Suspense>
  );
});
