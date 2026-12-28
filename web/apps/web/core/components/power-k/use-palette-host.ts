/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useLayoutEffect, useRef, useState, type KeyboardEvent } from "react";
// nerve imports
import { isComposing } from "@nerve/utils";
// lib
import type { TPowerKContext } from "@/lib/power-k/types";
// local imports
import type { TPowerKCommandsListProps } from "./ui/modal/commands-list";
import type { SelectionStart } from "./ui/modal/selection-start";

/** The keys that move the selection (cmdk's: with Ctrl, n, j and p too). */
const MOVES = new Set(["ArrowDown", "ArrowUp", "Home", "End"]);

type Host = {
  context: TPowerKContext;
  isOpen: boolean;
  onClose: () => void;
};

/**
 * What the two hosts of the commands do alike, the palette and the top navigation's box: the search, the choice of a
 * command and of an item of its page, and the keys of the search. Each has its own shell. Closed, a host keeps nothing
 * of them: no timer from a previous opening may erase a new query or command, and an exiting one runs no command.
 */
export function usePaletteHost({ context, isOpen, onClose }: Host) {
  const { activeCommand, setActiveCommand, setShouldShowContextBasedActions } = context;
  // states
  const [searchTerm, setSearchTerm] = useState("");
  const [isWorkspaceLevel, setIsWorkspaceLevel] = useState(false);
  // refs
  const start = useRef<SelectionStart>({ moved: false });

  const search = (term: string) => {
    start.current = { moved: false };
    setSearchTerm(term);
  };

  useLayoutEffect(() => {
    if (isOpen) return;
    start.current = { moved: false };
    setSearchTerm("");
    setActiveCommand(null);
    setShouldShowContextBasedActions(true);
  }, [isOpen, setActiveCommand, setShouldShowContextBasedActions]);

  const handleCommandSelect: TPowerKCommandsListProps["handleCommandSelect"] = (command) => {
    if (!isOpen) return;
    if (command.type === "action") {
      void command.action(context);
      if (command.closeOnSelect) context.closePalette();
      return;
    }
    setActiveCommand(command);
    search("");
  };

  const handlePick: TPowerKCommandsListProps["handlePick"] = (act) => {
    if (!isOpen || !activeCommand) return;
    // a page that stays open keeps the row picked, whatever the pick does to the others
    start.current.moved = true;
    void act();
    if (activeCommand.closeOnSelect) context.closePalette();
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
      // a search is emptied first, the host closed once there is none
      if (searchTerm) search("");
      else onClose();
      return true;
    }

    // back from a command's page to the commands; from there, the commands of what the page shows go
    if (event.key === "Backspace" && !searchTerm) {
      event.preventDefault();
      start.current = { command: activeCommand?.id, moved: false };
      if (activeCommand) setActiveCommand(null);
      else setShouldShowContextBasedActions(false);
      return true;
    }

    if (MOVES.has(event.key) || event.ctrlKey) start.current.moved = true;
    return false;
  };

  const list: TPowerKCommandsListProps = {
    context,
    handleCommandSelect,
    handlePick,
    isWorkspaceLevel,
    searchTerm,
    setSearchTerm: search,
    start,
    isOpen,
  };
  return {
    list,
    setIsWorkspaceLevel,
    handleKeyDown,
    // the commands are found by their names only where nothing else is searched: on a command's page, and in no workspace
    shouldFilter: searchTerm.length > 0 && (!!activeCommand || !context.params.workspaceSlug),
  };
}
