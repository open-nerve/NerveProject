/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { NodeViewWrapper, NodeViewContent } from "@tiptap/react";
import type { NodeViewProps } from "@tiptap/react";
import { CopyOutline, TickOutline } from "@makeplane/propel/icons";
import { useEffect, useRef, useState } from "react";
// nerve imports
import { useTranslation } from "@nerve/i18n";
// oxlint-disable-next-line no-restricted-imports -- to retire: another look than the app's tooltip
import { Tooltip } from "@nerve/propel/tooltip";
import { cn, copyTextToClipboard } from "@nerve/utils";
// extensions
import { controlTabIndex } from "@/extensions/block-controls";

export const CODE_BLOCK_CLASS = "my-2 rounded-lg bg-layer-3 p-4 text-primary";
export const CODE_BLOCK_CONTENT_CLASS = "whitespace-pre-wrap";

type Props = Pick<NodeViewProps, "editor" | "node">;

export function CodeBlockComponent({ editor, node }: Props) {
  const { t } = useTranslation();
  const [copy, setCopy] = useState<"copied" | "failed">();
  // The copied mark's reset, ended with the code block so it never sets state on an unmounted view.
  const copiedReset = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(copiedReset.current), []);

  const copyToClipboard = async () => {
    clearTimeout(copiedReset.current);
    setCopy(undefined);
    try {
      await copyTextToClipboard(node.textContent);
      setCopy("copied");
      copiedReset.current = setTimeout(() => setCopy(undefined), 1000);
    } catch {
      // the browser did not let the page write the clipboard
      setCopy("failed");
    }
  };

  return (
    <NodeViewWrapper className="code-block group/code relative">
      <Tooltip tooltipContent={t("editor.copy_code")}>
        <button
          type="button"
          tabIndex={controlTabIndex(editor.isEditable)}
          aria-label={t("editor.copy_code")}
          contentEditable={false}
          className={cn(
            "group/button focus-visible:outline-accent-primary absolute top-2 right-2 z-10 flex size-8 items-center justify-center rounded-md border border-subtle bg-layer-1 opacity-0 backdrop-blur-sm transition duration-150 ease-in-out group-hover/code:opacity-100 focus-visible:opacity-100 focus-visible:outline-2 focus-visible:outline-offset-2",
            {
              "bg-success-subtle hover:bg-success-subtle-1 active:bg-success-subtle-1": copy === "copied",
            }
          )}
          onClick={() => void copyToClipboard()}
        >
          {copy === "copied" ? (
            <TickOutline className="h-3 w-3 text-success-primary" />
          ) : (
            <CopyOutline className="h-3 w-3 text-tertiary group-hover/button:text-primary" />
          )}
        </button>
      </Tooltip>
      {copy === "failed" && (
        <span
          role="alert"
          contentEditable={false}
          className="absolute top-2 right-12 z-10 flex h-8 items-center rounded-md border border-subtle bg-layer-1 px-2 text-11 text-danger-primary"
        >
          {t("editor.copy_code_failed")}
        </span>
      )}

      <pre className={CODE_BLOCK_CLASS}>
        <NodeViewContent as="code" className={CODE_BLOCK_CONTENT_CLASS} />
      </pre>
    </NodeViewWrapper>
  );
}
