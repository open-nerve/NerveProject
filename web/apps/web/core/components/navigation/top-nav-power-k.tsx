/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useEffect, useLayoutEffect, type KeyboardEvent as ReactKeyboardEvent } from "react";
import { Command } from "cmdk";
import { observer } from "mobx-react";
// hooks
import { CloseOutline, SearchOutline } from "@makeplane/propel/icons";
import { useTranslation } from "@nerve/i18n";
import { cn } from "@nerve/utils";
// power-k
import { ProjectsAppPowerKCommandsList } from "@/components/power-k/ui/modal/commands-list";
import { powerKFilter } from "@/components/power-k/ui/modal/filter";
import { PowerKModalFooter } from "@/components/power-k/ui/modal/footer";
import { usePaletteContext } from "@/components/power-k/use-palette-context";
import { usePaletteHost } from "@/components/power-k/use-palette-host";
import { usePowerK } from "@/hooks/store/use-power-k";
import { useParams } from "react-router";
import { useExpandableSearch } from "@/hooks/use-expandable-search";

/** The top navigation's search box: the commands' host (usePaletteHost) in a panel that opens under it. */
export const TopNavPowerK = observer(() => {
  // router
  const { workspaceSlug, projectId, workItem } = useParams();
  const { t } = useTranslation();
  // store hooks
  const { setOpenTopNavSearch } = usePowerK();
  // expandable search hook
  const {
    isOpen,
    containerRef,
    inputRef,
    handleClose: closePanel,
    handleMouseDown,
    handleFocus,
    openPanel,
    openAndFocus,
  } = useExpandableSearch();
  const context = usePaletteContext(closePanel);
  const {
    list,
    setIsWorkspaceLevel,
    handleKeyDown: handleHostKey,
    shouldFilter,
  } = usePaletteHost({ context, isOpen, onClose: closePanel, escapeEmptiesFirst: false });
  const { searchTerm, setSearchTerm } = list;

  useLayoutEffect(() => () => closePanel(), [workspaceSlug, projectId, workItem, closePanel]);

  // The page's search command, and its shortcut, open this box
  useEffect(() => {
    setOpenTopNavSearch(openAndFocus);
    return () => setOpenTopNavSearch(null);
  }, [setOpenTopNavSearch, openAndFocus]);

  const handleClear = () => {
    setSearchTerm("");
    inputRef.current?.focus();
  };

  // the search is outside the list, which hears the keys that move in it and choose from it through this
  const handleKeyDown = (e: ReactKeyboardEvent) => {
    if (handleHostKey(e) || !isOpen) return;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      containerRef.current
        ?.querySelector("[cmdk-list]")
        ?.dispatchEvent(new KeyboardEvent("keydown", { key: e.key, bubbles: true, cancelable: true }));
    } else if (e.key === "Enter") {
      e.preventDefault();
      containerRef.current?.querySelector<HTMLElement>('[cmdk-item][aria-selected="true"]')?.click();
    }
  };

  return (
    // marked while open, as Headless UI marks its menus: the top navigation rises by it (top-navigation-root.tsx). The
    // field cannot say it itself: aria-expanded is a combobox's, not a text field's
    <div ref={containerRef} tabIndex={-1} className="relative outline-none" data-open={isOpen || undefined}>
      <div
        className={cn("relative z-30 flex w-[364px] items-center transition-all duration-300 ease-in-out", {
          "w-[554px]": isOpen,
        })}
      >
        <div
          className={cn(
            "flex h-7 w-full items-center rounded-lg border border-subtle-1 bg-layer-2 p-2 transition-colors duration-200",
            {
              "bg-layer-1": isOpen,
            }
          )}
        >
          <SearchOutline className="mr-2 size-3.5 shrink-0 text-placeholder" />
          <input
            ref={inputRef}
            type="text"
            value={searchTerm}
            onChange={(e) => {
              setSearchTerm(e.target.value);
              if (!isOpen) openPanel();
            }}
            onMouseDown={handleMouseDown}
            onFocus={handleFocus}
            onKeyDown={handleKeyDown}
            placeholder={t("power_k.search_commands")}
            aria-label={t("power_k.search_commands")}
            className="placeholder-text-placeholder min-w-0 flex-1 bg-transparent text-13 text-primary outline-none"
          />
          {searchTerm && (
            <button
              type="button"
              onClick={handleClear}
              aria-label={t("power_k.search_menu.clear_search")}
              className="ml-2 shrink-0"
            >
              <CloseOutline className="size-3.5 text-placeholder hover:text-primary" />
            </button>
          )}
        </div>
      </div>
      <div
        className={cn(
          "shadow-lg absolute -top-[6px] left-1/2 z-20 flex -translate-x-1/2 flex-col overflow-hidden rounded-md border border-subtle bg-surface-1 px-0 pt-10 transition-all duration-300 ease-in-out",
          {
            "max-h-[80vh] w-[574px] opacity-100": isOpen,
            "h-0 w-0 opacity-0": !isOpen,
          }
        )}
      >
        {isOpen && (
          <Command filter={powerKFilter} shouldFilter={shouldFilter} className="flex h-full w-full flex-col">
            <Command.Input value={searchTerm} hidden />
            {/* We can skip the header input since we have the main input above,
                     but we might need the context indicator if we want that feature.
                     For now, let's just render the list. */}

            <Command.List className="vertical-scrollbar scrollbar-sm max-h-[60vh] overflow-y-auto px-2 pb-4 outline-none">
              <ProjectsAppPowerKCommandsList {...list} />
            </Command.List>
            <PowerKModalFooter
              isWorkspaceLevel={list.isWorkspaceLevel}
              projectId={context.params.projectId}
              onWorkspaceLevelChange={setIsWorkspaceLevel}
            />
          </Command>
        )}
      </div>
    </div>
  );
});
