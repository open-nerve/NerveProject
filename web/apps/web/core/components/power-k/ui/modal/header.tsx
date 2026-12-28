/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useEffect, useRef } from "react";
import { Command } from "cmdk";
import { CloseOutline, SearchOutline } from "@makeplane/propel/icons";
import { useTranslation } from "@nerve/i18n";
// lib
import type { TPowerKContext } from "@/lib/power-k/types";
// local imports
import { PowerKModalContextIndicator } from "./context-indicator";

type Props = {
  context: TPowerKContext;
  isOpen: boolean;
  onSearchChange: (value: string) => void;
  searchTerm: string;
};

export function PowerKModalHeader(props: Props) {
  const { context, isOpen, searchTerm, onSearchChange } = props;
  // translation
  const { t } = useTranslation();
  const search = useRef<HTMLInputElement>(null);
  // Only a key opens the palette. The dialog, where the pointer is a finger, takes the focus itself as it opens (Headless
  // UI, to raise no keyboard on the screen): the search has it once the dialog is done.
  useEffect(() => {
    if (isOpen) queueMicrotask(() => search.current?.focus());
  }, [isOpen]);
  // derived values
  const placeholder = t(context.activeCommand?.i18n_placeholder ?? "power_k.page_placeholders.default");

  return (
    <div className="border-b border-subtle">
      {/* Context Indicator */}
      {context.shouldShowContextBasedActions && !context.activeCommand && (
        <PowerKModalContextIndicator
          activeContext={context.activeContext}
          handleClearContext={() => context.setShouldShowContextBasedActions(false)}
        />
      )}

      {/* Search Input */}
      <div className="flex items-center gap-2 px-4 py-3">
        <SearchOutline className="size-4 shrink-0 text-placeholder" />
        <Command.Input
          ref={search}
          value={searchTerm}
          onValueChange={onSearchChange}
          placeholder={placeholder}
          className="flex-1 bg-transparent text-13 text-primary placeholder-(--text-color-placeholder) outline-none"
        />
        {searchTerm && (
          <button
            type="button"
            aria-label={t("common.search.clear")}
            onClick={() => onSearchChange("")}
            className="flex-shrink-0 rounded-sm p-1 text-placeholder hover:bg-layer-1 hover:text-secondary"
          >
            <CloseOutline className="h-3 w-3" />
          </button>
        )}
      </div>
    </div>
  );
}
