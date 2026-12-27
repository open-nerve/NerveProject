/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { forwardRef, useCallback, useLayoutEffect, useMemo, useRef, useState } from "react";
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
  return (
    <>
      {!isReady && <StillContent {...props} onNeedEditor={need} />}
      {isNeeded && (
        // An editor is without what React draws in it, such as its mentions, until it is ready.
        <div className={isReady ? "contents" : "hidden"}>
          <LiteTextEditor
            {...props}
            handleEditorReady={(value) => {
              setIsReady(value);
              handleEditorReady?.(value);
            }}
          />
        </div>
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
