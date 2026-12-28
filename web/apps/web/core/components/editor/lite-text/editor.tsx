/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { forwardRef, lazy, Suspense } from "react";
import type { EditorRefApi } from "@nerve/editor";
import { cn } from "@nerve/utils";
import { TextRoom } from "../text-room";
import type { LiteTextEditorWrapperProps } from "./types";

const LoadedEditor = lazy(() =>
  import("./editor-implementation").then((module) => ({ default: module.LiteTextEditor }))
);

export const LiteTextEditor = forwardRef<EditorRefApi, LiteTextEditorWrapperProps>(function LiteTextEditor(props, ref) {
  const {
    containerClassName,
    displayConfig,
    editable,
    initialValue,
    parentClassName,
    showToolbarInitially = true,
  } = props;
  return (
    <Suspense
      fallback={
        <div className={cn("border border-transparent", { "p-3": editable }, parentClassName)}>
          <TextRoom
            html={initialValue}
            className={cn(containerClassName, "relative", { "p-2": !editable })}
            fontSize={displayConfig?.fontSize}
          />
          {/* the toolbar's */}
          {editable && showToolbarInitially && <div className="mt-3 h-9" />}
        </div>
      }
    >
      <LoadedEditor {...props} ref={ref} />
    </Suspense>
  );
});
