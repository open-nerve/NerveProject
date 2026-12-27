/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useLayoutEffect, useState, type KeyboardEvent } from "react";
// nerve imports
import { isComposing } from "@nerve/utils";
// hooks
import { usePowerK } from "@/hooks/store/use-power-k";
// lib
import type { TPowerKContext } from "@/lib/power-k/types";
// local imports
import type { TPowerKCommandsListProps } from "./ui/modal/commands-list";

type Host = {
  context: TPowerKContext;
  isOpen: boolean;
  onClose: () => void;
  /** Whether Escape empties a search first, and closes the host once it is empty; else it does both at once. */
  escapeEmptiesFirst: boolean;
};

/**
 * What the two hosts of the commands do alike, the palette and the top navigation's box: the search, the choice of a
 * command and of an item of its page, and the keys of the search. Each has its own shell. Closed, a host keeps nothing
 * of them: no timer from a previous opening may erase a new query or command, and an exiting one runs no command.
 */
export function usePaletteHost({ context, isOpen, onClose, escapeEmptiesFirst }: Host) {
  const { setActiveCommand, setShouldShowContextBasedActions } = context;
  // states
  const [searchTerm, setSearchTerm] = useState("");
  const [isWorkspaceLevel, setIsWorkspaceLevel] = useState(false);
  // store hooks
  const { activePage, setActivePage } = usePowerK();

  useLayoutEffect(() => {
    if (isOpen) return;
    setSearchTerm("");
    setActivePage(null);
    setActiveCommand(null);
    setShouldShowContextBasedActions(true);
  }, [isOpen, setActivePage, setActiveCommand, setShouldShowContextBasedActions]);

  const handleCommandSelect: TPowerKCommandsListProps["handleCommandSelect"] = (command) => {
    if (!isOpen) return;
    if (command.type === "action") {
      void command.action(context);
      if (command.closeOnSelect) context.closePalette();
      return;
    }
    setActiveCommand(command);
    setActivePage(command.page);
    setSearchTerm("");
  };

  const handlePageDataSelection: TPowerKCommandsListProps["handlePageDataSelection"] = (data) => {
    if (!isOpen) return;
    const command = context.activeCommand;
    if (command?.type === "change-page") void command.onSelect(data, context);
    if (command?.closeOnSelect) context.closePalette();
  };

  /** Takes a key pressed in the search, and says whether it was the host's or the input method's. */
  const handleKeyDown = (event: KeyboardEvent): boolean => {
    // a key an input method takes is the method's: an Escape that ends a composition in the search neither empties it
    // nor closes the host, a Backspace in one leaves the page where it is
    if (isComposing(event.nativeEvent)) return true;

    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
      event.preventDefault();
      // this close must not also reach the document's shortcut, which opens the palette
      event.stopPropagation();
      onClose();
      return true;
    }

    if (event.key === "Escape") {
      event.preventDefault();
      if (searchTerm && escapeEmptiesFirst) setSearchTerm("");
      else onClose();
      return true;
    }

    // back from a command's page to the commands; from there, the commands of what the page shows go
    if (event.key === "Backspace" && !searchTerm) {
      event.preventDefault();
      if (activePage) {
        setActivePage(null);
        setActiveCommand(null);
      } else setShouldShowContextBasedActions(false);
      return true;
    }

    return false;
  };

  const list: TPowerKCommandsListProps = {
    activePage,
    context,
    handleCommandSelect,
    handlePageDataSelection,
    isWorkspaceLevel,
    searchTerm,
    setSearchTerm,
    isOpen,
  };
  return {
    list,
    setIsWorkspaceLevel,
    handleKeyDown,
    // the commands are found by their names only where nothing else is searched: on a command's page, and in no workspace
    shouldFilter: searchTerm.length > 0 && (!!activePage || !context.params.workspaceSlug),
  };
}
