/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { forwardRef, useCallback, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
// components
import { EditorWrapper } from "@/components/editors/editor-wrapper";
import { StillContent } from "@/components/editors/still-content";
// extensions
import { EnterKeyExtension } from "@/extensions";
// types
import type { EditorRefApi, ILiteTextEditorProps } from "@/types";

function LiteTextEditor(props: ILiteTextEditorProps) {
  const { onEnterKeyPress, extensions: externalExtensions } = props;

  const latestOnEnterKeyPress = useRef(onEnterKeyPress);
  useLayoutEffect(() => {
    latestOnEnterKeyPress.current = onEnterKeyPress;
  }, [onEnterKeyPress]);

  const extensions = useMemo(
    () => [...(externalExtensions ?? []), EnterKeyExtension(latestOnEnterKeyPress)],
    [externalExtensions]
  );

  return <EditorWrapper {...props} extensions={extensions} />;
}

function LiteTextEditorWhenSeen(props: ILiteTextEditorProps) {
  const { handleEditorReady } = props;
  const [isNeeded, setIsNeeded] = useState(false);
  const [isReady, setIsReady] = useState(false);
  const need = useCallback(() => setIsNeeded(true), []);
  // An editor is without what React draws in it, such as its mentions, until it is ready. It is not in the page before,
  // which would have the text twice.
  const place = useRef<HTMLDivElement>(null);
  const [frame] = useState(() => document.createElement("div"));
  useLayoutEffect(() => {
    if (!isReady) return;
    place.current!.append(frame);
    return () => frame.remove();
  }, [frame, isReady]);
  return (
    <>
      <div ref={place}>{!isReady && <StillContent {...props} onNeedEditor={need} />}</div>
      {isNeeded &&
        createPortal(
          <LiteTextEditor
            {...props}
            handleEditorReady={(value) => {
              setIsReady(value);
              handleEditorReady?.(value);
            }}
          />,
          frame
        )}
    </>
  );
}

const LiteTextEditorWithRef = forwardRef(function LiteTextEditorWithRef(
  props: ILiteTextEditorProps,
  ref: React.ForwardedRef<EditorRefApi>
) {
  const Editor = props.isBuiltWhenSeen && !props.editable ? LiteTextEditorWhenSeen : LiteTextEditor;
  return <Editor {...props} forwardedRef={ref as React.MutableRefObject<EditorRefApi | null>} />;
});

LiteTextEditorWithRef.displayName = "LiteTextEditorWithRef";

export { LiteTextEditorWithRef };
