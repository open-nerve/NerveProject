/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { useContext, useLayoutEffect, useMemo, useState } from "react";
import { StoreContext } from "@/hooks/store/store-context";
import type { ContentView } from "@/store/asset/content-view";
import type { RootStore } from "@/store/root.store";
import { EditorAssets, type ContentImages } from "./editor-assets";
export function useEditorAssets(view: ContentView | undefined, readOnly = false): ContentImages | undefined {
  const root = useContext(StoreContext);
  const [held, setHeld] = useState<{ root: RootStore; view: ContentView; owner: EditorAssets }>();
  useLayoutEffect(() => {
    if (!view?.current) return;
    const owner = new EditorAssets(root, view);
    setHeld({ root, view, owner });
    return owner.dispose;
  }, [root, view]);
  const images =
    view?.current && held?.root === root && held.view === view && !held.owner.images.signal.aborted
      ? held.owner.images
      : undefined;
  return useMemo(
    () =>
      images && readOnly
        ? {
            signal: images.signal,
            read: images.read,
            download: images.download,
            awaits: images.awaits,
            lacks: images.lacks,
          }
        : images,
    [images, readOnly]
  );
}
