/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { FullScreenOutline } from "@makeplane/propel/icons";
import { useEffect, useState } from "react";
// nerve imports
import type { Editor } from "@tiptap/core";
import { useTranslation } from "@nerve/i18n";
// oxlint-disable-next-line no-restricted-imports -- to retire: another look than the app's tooltip
import { Tooltip } from "@nerve/propel/tooltip";
// extensions
import { controlTabIndex } from "@/extensions/block-controls";
// local imports
import { ImageFullScreenModal } from "./modal";

type Props = {
  editor: Editor;
  image: {
    aspectRatio: number;
    download: (signal: AbortSignal) => Promise<void>;
    src: string;
    width: string;
  };
  toggleToolbarViewStatus: (val: boolean) => void;
};

export function ImageFullScreenActionRoot(props: Props) {
  const { t } = useTranslation();
  const { editor, image, toggleToolbarViewStatus } = props;
  // states
  const [isFullScreenEnabled, setIsFullScreenEnabled] = useState(false);
  // derived values
  const { download, src, width, aspectRatio } = image;

  useEffect(() => {
    toggleToolbarViewStatus(isFullScreenEnabled);
  }, [isFullScreenEnabled, toggleToolbarViewStatus]);

  useEffect(() => {
    if (!isFullScreenEnabled) return;
    editor.commands.addActiveDropbarExtension("image-viewer");
    return () => {
      if (!editor.isDestroyed) editor.commands.removeActiveDropbarExtension("image-viewer");
    };
  }, [editor, isFullScreenEnabled]);

  return (
    <>
      {isFullScreenEnabled && (
        <ImageFullScreenModal
          aspectRatio={aspectRatio}
          download={download}
          src={src}
          width={width}
          close={() => setIsFullScreenEnabled(false)}
        />
      )}
      <Tooltip tooltipContent={t("editor.image.full_screen")}>
        <button
          type="button"
          tabIndex={controlTabIndex(editor.isEditable)}
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            setIsFullScreenEnabled(true);
          }}
          className="grid h-full flex-shrink-0 place-items-center text-on-color/60 transition-colors hover:text-on-color"
          aria-label={t("editor.image.full_screen")}
        >
          <FullScreenOutline className="size-3" />
        </button>
      </Tooltip>
    </>
  );
}
